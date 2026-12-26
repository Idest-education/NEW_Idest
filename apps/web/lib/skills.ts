// Shapes of /skills responses, and which rated parts belong to which criterion.
// The keys are the server's (apps/server/src/skills/taxonomy.ts); labels are in messages `skills`.
import type { CriterionKey, TaskType } from "./api";
import type { Messages } from "./messages/en";

export type PartKey = keyof Messages["skills"]["parts"];
export type ErrorKey = keyof Messages["skills"]["errors"];

export interface Fix {
  skill: ErrorKey;
  quote: string;
  hint: string;
  fix: string;
}

export interface ErrorSkill {
  skill: ErrorKey;
  status: "work_on" | "improving" | "not_seen" | null;
  essays: number;
  window: number;
  times: number;
  /** Times found per essay, oldest first. */
  counts: number[];
  examples: (Fix & { submissionId: string })[];
}

export interface LearnerProfile {
  analysed: number;
  parts: Partial<Record<PartKey, { now: number; before: number | null }>>;
  errors: ErrorSkill[];
  /** Once a habit, now gone; not repeated in `errors`. */
  fixed: { skill: ErrorKey; essays: number; cleanFor: number }[];
  focus: ErrorKey | null;
  description: { en: string; vi: string } | null;
}

export type SkillNote =
  | { status: "pending" | "none" }
  | {
      status: "ready";
      skill: ErrorKey | null;
      essays: number;
      window: number;
      fixes: Fix[];
      good: ErrorKey | null;
    };

export const MIN_ESSAYS = 3;

export function partKeys(criterion: CriterionKey, taskType: TaskType): PartKey[] {
  if (criterion === "task_response") {
    return taskType === "task_1"
      ? ["key_features", "clear_overview", "accurate_data", "useful_comparisons", "right_focus"]
      : ["answers_question", "clear_position", "developed_ideas", "convincing_support", "on_topic"];
  }
  if (criterion === "coherence_cohesion") return ["logical_order", "smooth_flow", "linking_words", "one_idea", "clear_references"];
  if (criterion === "lexical_resource") return ["word_range", "precise_words", "natural_phrases", "correct_forms", "formal_tone"];
  return ["sentence_variety", "complex_sentences", "few_errors", "verb_forms", "punctuation_marks"];
}
