import { umuxLite, type Answers } from '@repo/feedback-contract';

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** Net Promoter Score, -100 to 100: % answering 9–10 minus % answering 0–6. Null with no answers. */
export function npsScore(scores: number[]): number | null {
  if (!scores.length) return null;
  const promoters = scores.filter((s) => s >= 9).length;
  const detractors = scores.filter((s) => s <= 6).length;
  return Math.round(((promoters - detractors) / scores.length) * 100);
}

/** Headline survey numbers per role and overall: responses, mean UMUX-Lite, NPS. */
export function surveySummary(responses: { role: string; answers: unknown }[]) {
  const summarize = (rows: typeof responses) => {
    const answers = rows.map((r) => r.answers as Answers);
    const umux = answers.map(umuxLite).filter((x): x is number => x !== null);
    const nps = answers.map((a) => a.nps).filter((x): x is number => typeof x === 'number');
    const umuxMean = mean(umux);
    return {
      responses: rows.length,
      umuxLite: umuxMean === null ? null : Math.round(umuxMean * 10) / 10,
      nps: npsScore(nps),
      npsAnswers: nps.length,
    };
  };
  return {
    all: summarize(responses),
    teacher: summarize(responses.filter((r) => r.role === 'teacher')),
    student: summarize(responses.filter((r) => r.role === 'student')),
  };
}

/** `?page&limit` into Prisma's skip/take, capped like the other lists. */
export function paging(q: { page?: number; limit?: number }, fallback = 20) {
  const page = q.page ?? 1;
  const take = Math.min(q.limit ?? fallback, 100);
  return { page, take, skip: (page - 1) * take };
}

export function pageOf<T>(data: T[], total: number, page: number, take: number) {
  return { data, total, page, limit: take, totalPages: Math.max(1, Math.ceil(total / take)) };
}
