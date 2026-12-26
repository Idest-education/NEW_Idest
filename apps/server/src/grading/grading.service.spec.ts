import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BadRequestException, HttpException, NotFoundException } from '@nestjs/common';
import { Role, SubmissionStatus, TaskType } from '@prisma/client';
import { GradingService, type Caller } from './grading.service.js';

const ESSAY = `Some people think that public money should be spent on buses and trains, while others believe that
building new roads is more important. In my opinion, investing in public transport brings greater benefits
for most cities. Firstly, buses and trains can carry far more passengers than private cars, so they reduce
traffic congestion and the time people waste travelling to work. Secondly, public transport produces less
pollution per passenger, which improves air quality and public health. On the other hand, new roads are
still necessary in rural areas where few people live and buses would run almost empty. Overall, I believe
that governments should give priority to public transport in cities while maintaining essential roads elsewhere.`;

const DTO = { taskType: TaskType.task_2, taskPrompt: 'Discuss both views.', essayText: ESSAY };
const ANON: Caller = { user: null, clientHash: 'hash-1' };

function setup(limit = '10') {
  const prisma = {
    submission: { findFirst: vi.fn(), findMany: vi.fn(), count: vi.fn().mockResolvedValue(0), update: vi.fn(), create: vi.fn() },
    intakeFile: { count: vi.fn().mockResolvedValue(0), findUnique: vi.fn() },
    auditEvent: { create: vi.fn() },
    question: { findFirst: vi.fn() },
    $transaction: vi.fn(),
  };
  prisma.$transaction.mockImplementation((fn: (tx: typeof prisma) => unknown) => fn(prisma));
  prisma.submission.create.mockImplementation(({ data }) => ({
    id: 'sub-1',
    submittedAt: new Date('2026-10-11T00:00:00Z'),
    assignmentId: null,
    studentId: null,
    attemptNumber: null,
    ...data,
  }));
  const rabbitmq = { publishScoringJob: vi.fn().mockResolvedValue(true) };
  const audit = { logEvent: vi.fn() };
  const cloudinary = { uploadImage: vi.fn() };
  const config = { get: vi.fn((k: string) => (k === 'PUBLIC_DAILY_LIMIT' ? limit : undefined)) };
  const graders = { latestVersionId: vi.fn().mockResolvedValue('gv-1') };
  const platform = { assertEnabled: vi.fn(), assertNotBlocked: vi.fn() };
  const service = new GradingService(
    prisma as never,
    audit as never,
    rabbitmq as never,
    cloudinary as never,
    config as never,
    { create: vi.fn() } as never,
    graders as never,
    platform as never,
  );
  return { prisma, rabbitmq, service, graders, platform };
}

describe('GradingService.grade', () => {
  let t: ReturnType<typeof setup>;
  beforeEach(() => {
    t = setup();
  });

  it('stores an anonymous public submission with its task snapshot and queues it', async () => {
    const res = await t.service.grade(ANON, DTO);

    expect(res).toEqual({ id: 'sub-1', status: SubmissionStatus.queued });
    expect(t.prisma.submission.create.mock.calls[0][0].data).toMatchObject({
      source: 'public',
      ownerId: null,
      clientHash: 'hash-1',
      taskType: TaskType.task_2,
      taskPrompt: 'Discuss both views.',
    });
    expect(t.rabbitmq.publishScoringJob).toHaveBeenCalledWith(
      expect.objectContaining({ submissionId: 'sub-1', assignmentId: null, taskPrompt: 'Discuss both views.' }),
    );
  });

  it('refuses an anonymous caller past the daily limit, counting transcriptions too', async () => {
    t.prisma.submission.count.mockResolvedValue(7);
    t.prisma.intakeFile.count.mockResolvedValue(3);

    await expect(t.service.grade(ANON, DTO)).rejects.toBeInstanceOf(HttpException);
    expect(t.prisma.submission.create).not.toHaveBeenCalled();
  });

  const TEACHER: Caller = { user: { id: 'teacher-1', role: Role.teacher } as never, clientHash: 'hash-1' };
  /** Calls in the last day vs the last hour, told apart by the window start. */
  function calls(day: number, hour: number) {
    t.prisma.submission.count.mockImplementation(({ where }) =>
      Date.now() - where.submittedAt.gte.getTime() > 2 * 60 * 60 * 1000 ? day : hour,
    );
  }

  it('meters a signed-in teacher by account, not IP, and lets them past the anonymous cap', async () => {
    calls(99, 5);

    await t.service.grade(TEACHER, DTO);

    expect(t.prisma.submission.count.mock.calls[0][0].where).toMatchObject({ ownerId: 'teacher-1' });
    expect(t.prisma.submission.count.mock.calls[0][0].where.clientHash).toBeUndefined();
    expect(t.prisma.submission.create.mock.calls[0][0].data.ownerId).toBe('teacher-1');
  });

  it('refuses a teacher past the daily limit of 100', async () => {
    calls(100, 0);

    await expect(t.service.grade(TEACHER, DTO)).rejects.toMatchObject({
      response: { error: 'daily_limit_reached', limit: 100 },
    });
  });

  it('refuses anyone past the hourly limit of 30', async () => {
    calls(40, 30);

    await expect(t.service.grade(TEACHER, DTO)).rejects.toMatchObject({
      response: { error: 'hourly_limit_reached', limit: 30 },
    });
    expect(t.prisma.submission.create).not.toHaveBeenCalled();
  });

  it('reports whichever window has fewer gradings left', async () => {
    calls(95, 2);
    await expect(t.service.quota(TEACHER)).resolves.toEqual({ remaining: 5, limit: 100, window: 'day' });

    calls(10, 28);
    await expect(t.service.quota(TEACHER)).resolves.toEqual({ remaining: 2, limit: 30, window: 'hour' });
  });

  it('checks the admin switch and IP block for anonymous callers only', async () => {
    t.platform.assertNotBlocked.mockRejectedValueOnce(new HttpException({ error: 'blocked' }, 403));
    await expect(t.service.grade(ANON, DTO)).rejects.toMatchObject({ response: { error: 'blocked' } });
    expect(t.platform.assertEnabled).toHaveBeenCalledWith('anonymous_grading');
    expect(t.prisma.submission.create).not.toHaveBeenCalled();

    t.platform.assertEnabled.mockClear();
    t.platform.assertNotBlocked.mockRejectedValue(new HttpException({ error: 'blocked' }, 403));
    await t.service.grade(TEACHER, DTO);
    expect(t.platform.assertEnabled).not.toHaveBeenCalled();
  });

  it('rejects a flagged essay without storing it', async () => {
    await expect(t.service.grade(ANON, { ...DTO, essayText: 'too short' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(t.prisma.submission.create).not.toHaveBeenCalled();
  });

  it('returns the earlier submission for a repeated idempotency key', async () => {
    t.prisma.submission.findFirst.mockResolvedValue({ id: 'sub-0', status: SubmissionStatus.scored });

    await expect(t.service.grade(ANON, { ...DTO, idempotencyKey: 'k' })).resolves.toEqual({
      id: 'sub-0',
      status: SubmissionStatus.scored,
    });
    expect(t.prisma.submission.create).not.toHaveBeenCalled();
  });

  it("refuses someone else's transcription", async () => {
    t.prisma.intakeFile.findUnique.mockResolvedValue({ id: 'f1', batchId: null, ownerId: null, clientHash: 'other' });

    await expect(
      t.service.grade(ANON, { ...DTO, transcriptionId: '0b5c1f5e-8f9f-4a3b-9a59-1a2b3c4d5e6f' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("practises a bank question with the bank's prompt and chart, not the client's", async () => {
    t.prisma.question.findFirst.mockResolvedValue({
      id: 'q-1',
      taskType: TaskType.task_1,
      promptText: 'The chart shows museum visitors.',
      imageUrl: 'https://img/chart.png',
    });

    await t.service.grade(ANON, { ...DTO, questionId: 'q-1', taskPrompt: 'tampered' });
    expect(t.prisma.submission.create.mock.calls[0][0].data).toMatchObject({
      taskType: TaskType.task_1,
      taskPrompt: 'The chart shows museum visitors.',
      taskImageUrl: 'https://img/chart.png',
    });
  });

  it('refuses a hidden or unknown bank question', async () => {
    t.prisma.question.findFirst.mockResolvedValue(null);
    await expect(t.service.grade(ANON, { ...DTO, questionId: 'q-x' })).rejects.toBeInstanceOf(BadRequestException);
    expect(t.prisma.submission.create).not.toHaveBeenCalled();
  });

  it("scores with the teacher's custom grader when one is picked", async () => {
    await t.service.grade(TEACHER, { ...DTO, graderId: 'g-1' });
    expect(t.graders.latestVersionId).toHaveBeenCalledWith(TEACHER.user, 'g-1');
    expect(t.prisma.submission.create.mock.calls[0][0].data.graderVersionId).toBe('gv-1');
    expect(t.rabbitmq.publishScoringJob).toHaveBeenCalledWith(expect.objectContaining({ graderVersionId: 'gv-1' }));
  });

  it('keeps the essay as submitted when the queue is down', async () => {
    t.rabbitmq.publishScoringJob.mockResolvedValue(false);

    await expect(t.service.grade(ANON, DTO)).resolves.toEqual({ id: 'sub-1', status: SubmissionStatus.submitted });
    expect(t.prisma.submission.update).not.toHaveBeenCalled();
  });
});

describe('GradingService.progress', () => {
  it("returns the owner's graded essays oldest first with their latest AI scores", async () => {
    const t = setup();
    t.prisma.submission.findMany.mockResolvedValue([
      { id: 'new', taskType: 'task_2', submittedAt: new Date('2026-10-02'), scoringResults: [{ scores: { overall: 6.5 } }] },
      { id: 'old', taskType: 'task_2', submittedAt: new Date('2026-10-01'), scoringResults: [{ scores: { overall: 6 } }] },
    ]);

    const points = await t.service.progress('learner-1');
    expect(points.map((p) => [p.id, (p.scores as { overall: number }).overall])).toEqual([['old', 6], ['new', 6.5]]);
    expect(t.prisma.submission.findMany.mock.calls[0][0].where).toMatchObject({ ownerId: 'learner-1', source: 'public' });
  });
});

describe('GradingService.result', () => {
  it('prefers a live teacher-published result over the AI one', async () => {
    const t = setup();
    t.prisma.submission.findFirst.mockResolvedValue({
      id: 'sub-1',
      status: SubmissionStatus.published,
      scoringResults: [{ scores: { overall: 6 }, feedback: {} }],
      publishedResults: [{ finalScores: { overall: 6.5 }, finalFeedback: {} }],
    });

    const res = await t.service.result('sub-1');

    expect(res.result).toEqual({ by: 'teacher', scores: { overall: 6.5 }, feedback: {} });
  });

  it('opens a batch essay only while a teacher result is published', async () => {
    const t = setup();
    t.prisma.submission.findFirst.mockResolvedValue(null);

    await expect(t.service.result('sub-1')).rejects.toBeInstanceOf(NotFoundException);
    expect(t.prisma.submission.findFirst.mock.calls[0][0].where).toEqual({
      id: 'sub-1',
      OR: [{ source: 'public' }, { source: 'batch', publishedResults: { some: { unpublishedAt: null } } }],
    });
  });

  it('hides per-criterion evidence and reasoning from anonymous viewers only', async () => {
    const t = setup();
    const feedback = {
      comment: 'overall',
      criteria: { task_response: { comment: 'c', evidence: ['q'], reasoning: 'r' } },
      sentence_feedback: [],
    };
    t.prisma.submission.findFirst.mockResolvedValue({
      id: 'sub-1',
      status: SubmissionStatus.scored,
      scoringResults: [{ scores: { overall: 6 }, feedback }],
      publishedResults: [],
    });

    const anonymous = await t.service.result('sub-1');
    const signedIn = await t.service.result('sub-1', { id: 'u-1' } as never);

    expect(anonymous.result?.feedback).toEqual({ ...feedback, criteria: { task_response: { comment: 'c' } } });
    expect(signedIn.result?.feedback).toEqual(feedback);
  });
});
