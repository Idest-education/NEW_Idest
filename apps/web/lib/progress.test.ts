import { describe, expect, it } from "vitest";
import { progressStats, type ProgressPoint } from "./progress";

const point = (overall: number, gra = overall): ProgressPoint => ({
  id: String(Math.random()),
  taskType: "task_2",
  submittedAt: "2026-10-01T00:00:00Z",
  scores: { overall, task_response: overall, coherence_cohesion: overall, lexical_resource: overall, grammatical_range_accuracy: gra },
});

describe("progressStats", () => {
  it("averages the last five and compares them with the five before", () => {
    const s = progressStats([...Array(5)].map(() => point(5.5)).concat([...Array(5)].map(() => point(6.5, 5))));
    expect(s.count).toBe(10);
    expect(s.recentAvg).toBe(6.5);
    expect(s.change).toBe(1);
    expect(s.weakest?.key).toBe("grammatical_range_accuracy");
  });

  it("has no change until there are ten essays, and nothing at all when empty", () => {
    expect(progressStats([point(6), point(7)]).change).toBeNull();
    expect(progressStats([])).toMatchObject({ count: 0, recentAvg: null, change: null, weakest: null });
  });
});
