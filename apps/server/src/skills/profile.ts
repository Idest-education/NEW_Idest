/** Turns stored analyses into the learner's profile. Code does the counting; the AI never does. */
export interface Finding {
  skill: string;
  quote: string;
  hint: string;
  fix: string;
}

export interface Analysed {
  submissionId: string;
  wordCount: number;
  ratings: Record<string, { score: number; quote?: string }>;
  errors: Finding[];
}

export type SkillStatus = 'work_on' | 'improving' | 'not_seen' | null;

export const MIN_ESSAYS = 3;
const RATED = 5;
const WINDOW = 8;
const RECENT = 4;

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** `essays` are newest first. A part is averaged over its own last essays, so Task 1 and 2 never mix. */
export function ratedParts(essays: Analysed[]) {
  const scores: Record<string, number[]> = {};
  for (const e of essays) for (const [part, r] of Object.entries(e.ratings)) (scores[part] ??= []).push(r.score);
  return Object.fromEntries(
    Object.entries(scores).map(([part, s]) => [part, { now: mean(s.slice(0, RATED))!, before: mean(s.slice(RATED, 2 * RATED)) }]),
  );
}

export function errorSkills(essays: Analysed[]) {
  const window = essays.slice(0, WINDOW);
  const names = [...new Set(window.flatMap((e) => e.errors.map((x) => x.skill)))];
  const per100 = (list: Analysed[], skill: string) => {
    const words = list.reduce((n, e) => n + e.wordCount, 0);
    return words ? (100 * list.reduce((n, e) => n + e.errors.filter((x) => x.skill === skill).length, 0)) / words : 0;
  };
  return names
    .map((skill) => {
      const counts = window.map((e) => e.errors.filter((x) => x.skill === skill).length);
      const found = counts.filter((n) => n > 0).length;
      const recent = window.slice(0, RECENT);
      const before = window.slice(RECENT);
      let status: SkillStatus = null;
      if (before.length > 0 && per100(recent, skill) === 0) status = 'not_seen';
      // Two earlier essays at least, so one bad one does not read as progress.
      else if (before.length >= 2 && per100(before, skill) > 0 && per100(recent, skill) <= per100(before, skill) / 2)
        status = 'improving';
      else if (essays.length >= MIN_ESSAYS && found >= Math.ceil(window.length / 2)) status = 'work_on';
      return {
        skill,
        status,
        essays: found,
        window: window.length,
        times: counts.reduce((a, b) => a + b, 0),
        /** Oldest on the left. */
        counts: counts.reverse(),
        examples: window
          .flatMap((e) => e.errors.filter((x) => x.skill === skill).map((x) => ({ ...x, submissionId: e.submissionId })))
          .slice(0, 3),
      };
    })
    .sort((a, b) => Number(b.status === 'work_on') - Number(a.status === 'work_on') || b.essays - a.essays || b.times - a.times);
}

/**
 * Mistakes that were once a habit (MIN_ESSAYS essays or more) and are in none of the last RECENT.
 * Reads every essay, not the window, so a win stays on the page. One that comes back leaves the list.
 */
// shortcut: only as far back as the service reads (HISTORY essays); store fixes if a win must last longer.
export function fixedSkills(essays: Analysed[]) {
  const has = (e: Analysed, skill: string) => e.errors.some((x) => x.skill === skill);
  return [...new Set(essays.slice(RECENT).flatMap((e) => e.errors.map((x) => x.skill)))].flatMap((skill) => {
    const found = essays.filter((e) => has(e, skill)).length;
    const cleanFor = essays.findIndex((e) => has(e, skill));
    return cleanFor >= RECENT && found >= MIN_ESSAYS ? [{ skill, essays: found, cleanFor }] : [];
  });
}

/** The profile page; nothing is claimed before MIN_ESSAYS essays. */
export function buildProfile(essays: Analysed[]) {
  if (essays.length < MIN_ESSAYS) return { analysed: essays.length, parts: {}, errors: [], fixed: [], focus: null };
  const fixed = fixedSkills(essays);
  // A fixed mistake is listed once, not also among those that come back.
  const errors = errorSkills(essays).filter((e) => !fixed.some((f) => f.skill === e.skill));
  return {
    analysed: essays.length,
    parts: ratedParts(essays),
    errors,
    fixed,
    focus: errors.find((e) => e.status === 'work_on')?.skill ?? null,
  };
}

const squash = (s: string) => s.replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\s+/g, ' ').trim();

/** Drops a mistake listed more often than its words occur, so one slip is not counted twice. */
export function onlyAsOftenAsWritten(essay: string, findings: Finding[]): Finding[] {
  const text = squash(essay);
  const listed = new Map<string, number>();
  return findings.filter((f) => {
    const quote = squash(f.quote);
    const key = `${f.skill}|${quote}`;
    const n = (listed.get(key) ?? 0) + 1;
    listed.set(key, n);
    return n <= text.split(quote).length - 1;
  });
}

/** Whether a quote is really in the essay, ignoring line breaks and curly quotes. */
export const quoted = (essay: string, quote: unknown): quote is string =>
  typeof quote === 'string' && squash(quote).length > 0 && squash(essay).includes(squash(quote));
