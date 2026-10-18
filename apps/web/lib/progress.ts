import { CRITERIA, type CriterionKey, type Scores, type TaskType } from "./api";

export interface ProgressPoint {
  id: string;
  taskType: TaskType;
  submittedAt: string;
  scores: Scores;
}

/** How many recent essays the headline average and the weakest criterion look at. */
export const RECENT = 5;

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** Headline numbers for the progress page; `points` are oldest first. */
export function progressStats(points: ProgressPoint[]) {
  const recent = points.slice(-RECENT);
  const before = points.slice(-2 * RECENT, -RECENT);
  const recentAvg = mean(recent.map((p) => p.scores.overall));
  const beforeAvg = mean(before.map((p) => p.scores.overall));
  const byCriterion = CRITERIA.map((c) => ({ key: c.key as CriterionKey, avg: mean(recent.map((p) => p.scores[c.key])) }));
  const weakest = byCriterion.reduce<(typeof byCriterion)[number] | null>(
    (low, c) => (c.avg !== null && (low?.avg == null || c.avg < low.avg) ? c : low),
    null,
  );
  return {
    count: points.length,
    recentAvg,
    // Only once there is a full earlier window to compare with.
    change: recentAvg !== null && before.length === RECENT ? recentAvg - beforeAvg! : null,
    byCriterion,
    weakest,
  };
}
