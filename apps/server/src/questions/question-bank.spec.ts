import { describe, expect, it, vi } from 'vitest';
import { attachQuestion, normalizePrompt } from './question-bank.js';

describe('normalizePrompt', () => {
  it('drops IELTS boilerplate, case and punctuation', () => {
    const plain = normalizePrompt('Some people think X. Discuss both views.');
    const dressed = normalizePrompt(
      'You should spend about 40 minutes on this task. Write about the following topic: ' +
        'Some people think X... Discuss both views! Give reasons for your answer and include any ' +
        'relevant examples from your own knowledge or experience. Write at least 250 words.',
    );
    expect(dressed).toBe(plain);
    expect(plain).toBe('some people think x discuss both views');
  });

  it('keeps Vietnamese letters and digits', () => {
    expect(normalizePrompt('Năm 2020, giá: 5%')).toBe('năm 2020 giá 5');
  });
});

describe('attachQuestion', () => {
  const sub = { id: 's1', taskType: 'task_2' as const, taskPrompt: 'Some people think X.', taskImageUrl: null };
  const db = () => ({
    $queryRaw: vi.fn(),
    question: {
      findUniqueOrThrow: vi.fn(),
      upsert: vi.fn(),
      update: vi.fn(),
    },
    submission: { update: vi.fn() },
  });

  it('links to a near-duplicate instead of creating a question', async () => {
    const d = db();
    d.$queryRaw.mockResolvedValue([{ id: 'q1' }]);
    d.question.findUniqueOrThrow.mockResolvedValue({ id: 'q1', imageUrl: null });

    expect(await attachQuestion(d as never, sub)).toBe('q1');
    expect(d.question.upsert).not.toHaveBeenCalled();
    expect(d.submission.update).toHaveBeenCalledWith({ where: { id: 's1' }, data: { questionId: 'q1' } });
  });

  it('creates a question when nothing is similar', async () => {
    const d = db();
    d.$queryRaw.mockResolvedValue([]);
    d.question.upsert.mockResolvedValue({ id: 'q2', imageUrl: null });

    expect(await attachQuestion(d as never, sub)).toBe('q2');
    expect(d.question.upsert.mock.calls[0][0].create).toMatchObject({
      promptText: 'Some people think X.',
      promptNorm: 'some people think x',
    });
  });

  it('fills in a missing chart from a later essay', async () => {
    const d = db();
    d.$queryRaw.mockResolvedValue([{ id: 'q1' }]);
    d.question.findUniqueOrThrow.mockResolvedValue({ id: 'q1', imageUrl: null });

    await attachQuestion(d as never, { ...sub, taskType: 'task_1', taskImageUrl: 'https://img/c.png' });
    expect(d.question.update).toHaveBeenCalledWith({ where: { id: 'q1' }, data: { imageUrl: 'https://img/c.png' } });
  });

  it('never throws, so grading goes on when the bank fails', async () => {
    const d = db();
    d.$queryRaw.mockRejectedValue(new Error('db down'));

    expect(await attachQuestion(d as never, sub)).toBeNull();
    expect(d.submission.update).not.toHaveBeenCalled();
  });
});
