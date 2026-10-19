import { describe, expect, it, vi } from 'vitest';
import { ConflictException } from '@nestjs/common';
import { ExamsService, GRACE_MS } from './exams.service.js';

const EXAM = {
  id: 'e-1',
  ownerId: 't-1',
  title: 'Mock',
  token: 'tok',
  task1Prompt: 'The chart shows…',
  task1ImageUrl: 'https://img/c.png',
  task2Prompt: null,
  durationMinutes: 20,
  violationLimit: 3,
  batchId: 'b-1',
  closedAt: null,
  owner: { displayName: 'Ms T' },
};

function setup(attempt: Record<string, unknown> | null = null) {
  const prisma = {
    exam: { findUnique: vi.fn().mockResolvedValue(EXAM) },
    examAttempt: {
      count: vi.fn().mockResolvedValue(0),
      create: vi.fn((a) => ({ id: 'a-1', violationCount: 0, submittedAt: null, submitReason: null, draft: {}, ...a.data })),
      findUnique: vi.fn().mockResolvedValue(attempt && { ...attempt, exam: EXAM }),
      updateMany: vi.fn(),
    },
    $queryRaw: vi.fn(),
  };
  const service = new ExamsService(prisma as never, {} as never, {} as never, {} as never, {} as never);
  const finalize = vi.spyOn(service, 'finalize').mockResolvedValue(1);
  return { prisma, service, finalize };
}

describe('ExamsService', () => {
  it('keeps the questions out of the preview', async () => {
    const preview = await setup().service.preview('tok');
    expect(preview).toEqual({ id: expect.any(String), title: 'Mock', teacher: 'Ms T', tasks: ['task_1'], durationMinutes: 20, violationLimit: 3, closed: false });
  });

  it('starts the clock on the server and returns the questions', async () => {
    const t = setup();
    const view = await t.service.start('tok', ' An ', 'hash');
    const data = t.prisma.examAttempt.create.mock.calls[0][0].data;
    expect(data.takerName).toBe('An');
    expect(data.deadlineAt.getTime() - data.startedAt.getTime()).toBe(20 * 60_000);
    expect(view.tasks).toEqual([{ taskType: 'task_1', prompt: 'The chart shows…', imageUrl: 'https://img/c.png' }]);
  });

  it('refuses new attempts on a closed exam', async () => {
    const t = setup();
    t.prisma.exam.findUnique.mockResolvedValue({ ...EXAM, closedAt: new Date() });
    await expect(t.service.start('tok', 'An', 'h')).rejects.toBeInstanceOf(ConflictException);
  });

  it('submits the attempt when the flags reach the limit', async () => {
    const t = setup({ id: 'a-1', deadlineAt: new Date(Date.now() + 60_000), submittedAt: null, violationCount: 2 });
    t.prisma.$queryRaw.mockResolvedValue([{ violation_count: 3 }]);
    const out = await t.service.flag('a-1', [{ type: 'left_page', at: new Date().toISOString() }]);
    expect(out).toEqual({ violationCount: 3, submitted: true });
    expect(t.finalize).toHaveBeenCalledWith('a-1', 'violations');
  });

  it('only flags when the teacher set no limit', async () => {
    const t = setup({ id: 'a-1', deadlineAt: new Date(Date.now() + 60_000), submittedAt: null, violationCount: 9 });
    t.prisma.examAttempt.findUnique.mockResolvedValue({
      id: 'a-1', deadlineAt: new Date(Date.now() + 60_000), submittedAt: null, violationCount: 9, exam: { ...EXAM, violationLimit: null },
    });
    t.prisma.$queryRaw.mockResolvedValue([{ violation_count: 10 }]);
    expect((await t.service.flag('a-1', [{ type: 'paste', at: new Date().toISOString() }])).submitted).toBe(false);
    expect(t.finalize).not.toHaveBeenCalled();
  });

  it('takes the answers sent at the end, but past the grace period keeps the autosave', async () => {
    const onTime = setup({ id: 'a-1', deadlineAt: new Date(Date.now() - GRACE_MS / 2), submittedAt: null, violationCount: 0 });
    await onTime.service.submit('a-1', { task_1: 'final' });
    expect(onTime.finalize).toHaveBeenCalledWith('a-1', 'taker', { task_1: 'final' });

    const late = setup({ id: 'a-1', deadlineAt: new Date(Date.now() - GRACE_MS * 2), submittedAt: null, violationCount: 0 });
    await late.service.submit('a-1', { task_1: 'typed after time' });
    expect(late.finalize).toHaveBeenCalledWith('a-1', 'time', undefined);
  });

  it('refuses autosaves once the attempt is over', async () => {
    const t = setup({ id: 'a-1', deadlineAt: new Date(Date.now() + 60_000), submittedAt: new Date(), violationCount: 0 });
    await expect(t.service.saveDraft('a-1', { task_1: 'x' })).rejects.toBeInstanceOf(ConflictException);
  });
});
