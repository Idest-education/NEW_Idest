import { describe, expect, it, vi } from 'vitest';
import { ConflictException, ForbiddenException } from '@nestjs/common';
import { GraderDraftStatus, Role, type User } from '@prisma/client';
import { GradersService } from './graders.service.js';

const TEACHER = { id: 't-1', role: Role.teacher } as User;
const CRITERIA = ['task_response', 'coherence_cohesion', 'lexical_resource', 'grammatical_range_accuracy'].map((key) => ({
  key,
  name: `N ${key}`,
  description: `D ${key}`,
}));

function setup(draft: Record<string, unknown> | null = null) {
  const tx = {
    grader: { create: vi.fn().mockResolvedValue({ id: 'g-1', name: 'Grade 6' }), findUniqueOrThrow: vi.fn(), update: vi.fn() },
    graderVersion: { findFirst: vi.fn().mockResolvedValue(null), create: vi.fn((a) => ({ id: 'gv-1', ...a.data })) },
    graderDraft: { delete: vi.fn() },
    auditEvent: { create: vi.fn() },
  };
  const prisma = {
    graderDraft: {
      findUnique: vi.fn().mockResolvedValue(draft),
      findFirst: vi.fn().mockResolvedValue(draft),
      findUniqueOrThrow: vi.fn().mockResolvedValue(draft),
      create: vi.fn((a) => ({ id: 'd-1', ...a.data })),
      update: vi.fn((a) => ({ ...draft, ...a.data })),
      updateMany: vi.fn(),
    },
    graderVersion: { findFirst: vi.fn() },
    $transaction: vi.fn((fn: (t: typeof tx) => unknown) => fn(tx)),
  };
  const rabbitmq = { publishGraderJob: vi.fn().mockResolvedValue(true), consumeGraderResults: vi.fn() };
  return { prisma, tx, rabbitmq, service: new GradersService(prisma as never, rabbitmq as never) };
}

const DRAFT = { id: 'd-1', ownerId: 't-1', graderId: null, name: 'Grade 6', level: 'A2', scaleMax: 10, brief: 'Be kind.' };

describe('GradersService drafts', () => {
  it('stores the first round of questions, at most four', async () => {
    const t = setup({ ...DRAFT, status: GraderDraftStatus.pending, round: 1 });
    await t.service.handleResult({ draftId: 'd-1', status: 'questions', questions: ['a', 'b', 'c', 'd', 'e'] });
    expect(t.prisma.graderDraft.updateMany.mock.calls[0][0].data).toEqual({
      status: GraderDraftStatus.questions,
      questions: ['a', 'b', 'c', 'd'],
    });
  });

  it('fails a second round that asks again, instead of opening another round', async () => {
    const t = setup({ ...DRAFT, status: GraderDraftStatus.pending, round: 2 });
    await t.service.handleResult({ draftId: 'd-1', status: 'questions', questions: ['more?'] });
    expect(t.prisma.graderDraft.updateMany.mock.calls[0][0].data.status).toBe(GraderDraftStatus.failed);
  });

  it('ignores a late reply for a draft that already moved on', async () => {
    const t = setup({ ...DRAFT, status: GraderDraftStatus.ready, round: 1 });
    await t.service.handleResult({ draftId: 'd-1', status: 'failed', error: 'x' });
    expect(t.prisma.graderDraft.updateMany).not.toHaveBeenCalled();
  });

  it('sends the answers as the final round', async () => {
    const t = setup({ ...DRAFT, status: GraderDraftStatus.questions, round: 1, questions: ['Whole numbers?'] });
    await t.service.answer(TEACHER, 'd-1', { answers: ['Yes'] });
    expect(t.rabbitmq.publishGraderJob).toHaveBeenCalledWith(
      expect.objectContaining({ final: true, answers: [{ question: 'Whole numbers?', answer: 'Yes' }] }),
    );
  });

  it('allows only one question round', async () => {
    const t = setup({ ...DRAFT, status: GraderDraftStatus.questions, round: 2, questions: ['q'] });
    await expect(t.service.answer(TEACHER, 'd-1', { answers: ['a'] })).rejects.toBeInstanceOf(ConflictException);
  });

  it('marks the draft failed when the queue is down', async () => {
    const t = setup();
    t.rabbitmq.publishGraderJob.mockResolvedValue(false);
    const out = await t.service.createDraft(TEACHER, { name: 'Grade 6', level: 'A2', scaleMax: 10, brief: 'Be kind.' });
    expect(out.status).toBe(GraderDraftStatus.failed);
  });
});

describe('GradersService.save', () => {
  it('saves a ready draft as version 1 of a new grader, criteria in slot order', async () => {
    const t = setup({ ...DRAFT, status: GraderDraftStatus.ready, answers: [{ question: 'q', answer: 'a' }] });
    const out = await t.service.save(TEACHER, 'd-1', { systemPrompt: ' You grade A2. ', criteria: [...CRITERIA].reverse() as never });
    const data = t.tx.graderVersion.create.mock.calls[0][0].data;
    expect(data).toMatchObject({ version: 1, scaleMax: 10, systemPrompt: 'You grade A2.', clarifications: [{ question: 'q', answer: 'a' }] });
    expect(data.criteria.map((c: { key: string }) => c.key)).toEqual(CRITERIA.map((c) => c.key));
    expect(t.tx.graderDraft.delete).toHaveBeenCalled();
    expect(out.latest.id).toBe('gv-1');
  });

  it('adds the next version when the draft edits an existing grader', async () => {
    const t = setup({ ...DRAFT, graderId: 'g-1', status: GraderDraftStatus.ready });
    t.tx.grader.findUniqueOrThrow.mockResolvedValue({ id: 'g-1', name: 'Grade 6' });
    t.tx.graderVersion.findFirst.mockResolvedValue({ version: 3 });
    await t.service.save(TEACHER, 'd-1', { systemPrompt: 'p', criteria: CRITERIA as never });
    expect(t.tx.grader.create).not.toHaveBeenCalled();
    expect(t.tx.graderVersion.create.mock.calls[0][0].data.version).toBe(4);
  });
});

describe('GradersService.latestVersionId', () => {
  it('is for teachers only', async () => {
    const t = setup();
    await expect(t.service.latestVersionId({ id: 'l', role: Role.learner } as User, 'g-1')).rejects.toBeInstanceOf(ForbiddenException);
    await expect(t.service.latestVersionId(null, 'g-1')).rejects.toBeInstanceOf(ForbiddenException);
  });
});
