import { describe, expect, it, vi } from 'vitest';
import { QuestionsService } from './questions.service.js';

function setup() {
  const prisma = { question: { count: vi.fn().mockResolvedValue(0), findMany: vi.fn().mockResolvedValue([]) } };
  return { prisma, service: new QuestionsService(prisma as never) };
}

describe('QuestionsService.list', () => {
  it('sorts by how often a question was answered by default', async () => {
    const t = setup();
    await t.service.list({});
    expect(t.prisma.question.findMany.mock.calls[0][0].orderBy[0]).toEqual({ submissions: { _count: 'desc' } });
  });

  it('sorts newest first on request, and never shows hidden questions', async () => {
    const t = setup();
    await t.service.list({ sort: 'new', taskType: 'task_1', page: 2, limit: 12 });
    const args = t.prisma.question.findMany.mock.calls[0][0];
    expect(args.orderBy[0]).toEqual({ createdAt: 'desc' });
    expect(args.where).toMatchObject({ hiddenAt: null, taskType: 'task_1' });
    expect(args.skip).toBe(12);
  });
});
