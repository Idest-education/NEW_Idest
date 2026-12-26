import { describe, expect, it, vi } from 'vitest';
import { ForbiddenException } from '@nestjs/common';
import type { User } from '@prisma/client';
import { SkillsService } from './skills.service.js';

const descriptor = { modelName: 'skills/x', modelVersion: '1', provider: 'p', taskType: 'skills', configuration: {} };

function make(submission: unknown) {
  const prisma = {
    submission: {
      findFirst: vi.fn().mockResolvedValue(submission),
      findUnique: vi.fn().mockResolvedValue(submission),
      findMany: vi.fn().mockResolvedValue([]),
    },
    aiModelVersion: { upsert: vi.fn().mockResolvedValue({ id: 'mv' }) },
    skillAnalysis: { create: vi.fn() },
  };
  const rabbitmq = { publishSkillsJob: vi.fn(), consumeSkillsResults: vi.fn() };
  return { prisma, rabbitmq, service: new SkillsService(prisma as never, rabbitmq as never) };
}

describe('SkillsService', () => {
  it('drops unknown keys, bad scores and quotes that are not in the essay', async () => {
    const { prisma, service } = make({ essayText: 'He go to school.', taskType: 'task_2', ownerId: 'u1' });
    await service.saveAnalysis({
      kind: 'analyse',
      status: 'completed',
      submissionId: 's1',
      modelDescriptor: descriptor,
      ratings: [
        { part: 'clear_position', score: 4, quote: 'invented' },
        { part: 'clear_overview', score: 3 },
        { part: 'on_topic', score: 9 },
      ],
      errors: [
        { skill: 'agreement', quote: 'He go', hint: 'h', fix: 'He goes' },
        { skill: 'agreement', quote: 'She go', hint: 'h', fix: 'f' },
        { skill: 'made_up', quote: 'He go', hint: 'h', fix: 'f' },
      ],
    });
    const { data } = prisma.skillAnalysis.create.mock.calls[0][0];
    expect(data.status).toBe('completed');
    expect(data.ratings).toEqual({ clear_position: { score: 4 } });
    expect(data.errors).toEqual([{ skill: 'agreement', quote: 'He go', hint: 'h', fix: 'He goes' }]);
  });

  it('asks for a description at the third essay, not again at the fourth', async () => {
    const { prisma, rabbitmq, service } = make({ essayText: 'x', taskType: 'task_2', ownerId: 'u1' });
    const row = (i: number) => ({ id: `s${i}`, wordCount: 250, skillAnalyses: [{ ratings: {}, errors: [] }] });
    Object.assign(prisma, { learnerProfile: { findFirst: vi.fn().mockResolvedValue(null) } });
    const result = {
      kind: 'analyse' as const,
      status: 'completed' as const,
      submissionId: 's1',
      modelDescriptor: descriptor,
      ratings: [{ part: 'on_topic', score: 4 }],
    };
    for (const n of [3, 4]) {
      prisma.submission.findMany.mockResolvedValue(Array.from({ length: n }, (_, i) => row(i)));
      await service.saveAnalysis(result);
    }
    expect(rabbitmq.publishSkillsJob).toHaveBeenCalledTimes(1);
  });

  it('records a failed run as failed', async () => {
    const { prisma, service } = make({ essayText: 'x', taskType: 'task_2', ownerId: 'u1' });
    await service.saveAnalysis({ kind: 'analyse', status: 'failed', submissionId: 's1', error: 'boom' });
    expect(prisma.skillAnalysis.create.mock.calls[0][0].data.status).toBe('failed');
  });

  it("never shows one learner another learner's note", async () => {
    const { service } = make({ ownerId: 'someone', submittedAt: new Date(), skillAnalyses: [] });
    await expect(service.note({ id: 'u1' } as User, 's1')).rejects.toThrow(ForbiddenException);
  });
});
