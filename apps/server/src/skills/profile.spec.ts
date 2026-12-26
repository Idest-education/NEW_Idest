import { describe, expect, it } from 'vitest';
import { buildProfile, onlyAsOftenAsWritten, quoted, type Analysed } from './profile.js';

const essay = (i: number, articles: number, score = 3): Analysed => ({
  submissionId: `s${i}`,
  wordCount: 250,
  ratings: { clear_position: { score } },
  errors: Array.from({ length: articles }, () => ({ skill: 'articles', quote: 'q', hint: 'h', fix: 'f' })),
});

describe('buildProfile', () => {
  it('claims nothing before three essays', () => {
    expect(buildProfile([essay(1, 3), essay(2, 3)])).toEqual({ analysed: 2, parts: {}, errors: [], fixed: [], focus: null });
  });

  it('marks an error in half the recent essays as work_on and focuses it', () => {
    const p = buildProfile([essay(1, 2), essay(2, 0), essay(3, 1)]);
    expect(p.focus).toBe('articles');
    expect(p.errors[0]).toMatchObject({ status: 'work_on', essays: 2, times: 3, counts: [1, 0, 2] });
  });

  it('newest first: fewer recent errors is improving, none is not_seen', () => {
    const before = [essay(5, 4), essay(6, 4), essay(7, 4), essay(8, 4)];
    expect(buildProfile([essay(1, 1), essay(2, 1), essay(3, 0), essay(4, 0), ...before]).errors[0].status).toBe('improving');
    // Gone for four essays: a habit moves to `fixed`, a rarer slip is only not seen.
    const clean = [essay(1, 0), essay(2, 0), essay(3, 0), essay(4, 0)];
    expect(buildProfile([...clean, ...before]).fixed).toHaveLength(1);
    expect(buildProfile([...clean, ...before.slice(2)]).errors[0].status).toBe('not_seen');
  });

  it('keeps a fixed habit after it leaves the window, and drops it when it comes back', () => {
    const clean = Array.from({ length: 9 }, (_, i) => essay(i, 0));
    const habit = [essay(10, 2), essay(11, 1), essay(12, 1)];
    const p = buildProfile([...clean, ...habit]);
    expect(p.fixed).toEqual([{ skill: 'articles', essays: 3, cleanFor: 9 }]);
    expect(p.errors).toEqual([]);
    expect(buildProfile([essay(20, 1), ...clean, ...habit]).fixed).toEqual([]);
    expect(buildProfile([...clean, ...habit.slice(1)]).fixed).toEqual([]);
  });

  it('averages a part over its last five essays against the five before', () => {
    const essays = [...Array.from({ length: 5 }, (_, i) => essay(i, 0, 4)), essay(9, 0, 2)];
    expect(buildProfile(essays).parts.clear_position).toEqual({ now: 4, before: 2 });
  });
});

describe('onlyAsOftenAsWritten', () => {
  it('keeps a repeat only when the words are repeated too', () => {
    const f = { skill: 'articles', quote: 'in big city', hint: 'h', fix: 'f' };
    expect(onlyAsOftenAsWritten('Cars in big city.', [f, f])).toHaveLength(1);
    expect(onlyAsOftenAsWritten('in big city and in big city', [f, f, f])).toHaveLength(2);
  });
});

describe('quoted', () => {
  it('accepts only text that is in the essay', () => {
    expect(quoted("It's\n a  fine day", 'It’s a fine day')).toBe(true);
    expect(quoted('a fine day', 'a bad day')).toBe(false);
    expect(quoted('a fine day', '  ')).toBe(false);
  });
});
