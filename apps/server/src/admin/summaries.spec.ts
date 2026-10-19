import { describe, expect, it } from 'vitest';
import { npsScore, surveySummary } from './summaries.js';

describe('npsScore', () => {
  it('is promoters minus detractors, as a whole percentage', () => {
    // 2 promoters, 1 passive, 1 detractor of 4.
    expect(npsScore([10, 9, 8, 3])).toBe(25);
    expect(npsScore([0, 6])).toBe(-100);
  });

  it('is null with no answers', () => {
    expect(npsScore([])).toBeNull();
  });
});

describe('surveySummary', () => {
  it('splits by role and skips unanswered items', () => {
    const s = surveySummary([
      { role: 'teacher', answers: { ux1: 5, ux2: 5, nps: 10 } },
      { role: 'teacher', answers: { ux1: 1, ux2: 1 } },
      { role: 'student', answers: { ux1: 3, ux2: 3, nps: 5 } },
    ]);
    expect(s.teacher).toEqual({ responses: 2, umuxLite: 50, nps: 100, npsAnswers: 1 });
    expect(s.student).toEqual({ responses: 1, umuxLite: 50, nps: -100, npsAnswers: 1 });
    expect(s.all.responses).toBe(3);
    expect(s.all.nps).toBe(0);
  });
});
