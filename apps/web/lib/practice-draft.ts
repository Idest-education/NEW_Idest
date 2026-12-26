import { readStore, writeStore } from "./storage";

/** An unfinished practice answer, kept in this browser. `left` is the exam time remaining, in ms. */
export interface PracticeDraft {
  essay: string;
  left: number;
}

// Per account, so classmates sharing a computer do not open each other's drafts.
const keyOf = (questionId: string, owner?: string) => `practice-draft:${owner ?? "anon"}:${questionId}`;

/** The account's draft, or the one written before signing in. */
export function readDraft(questionId: string, owner?: string): PracticeDraft | null {
  const raw = readStore(keyOf(questionId, owner)) ?? readStore(keyOf(questionId));
  if (!raw) return null;
  try {
    const d = JSON.parse(raw) as Partial<PracticeDraft> | null;
    return typeof d?.essay === "string" && d.essay && typeof d.left === "number" ? { essay: d.essay, left: d.left } : null;
  } catch {
    return null;
  }
}

/** Saves the draft; an empty or null one clears it, along with the signed-out copy it came from. */
export function saveDraft(questionId: string, owner: string | undefined, draft: PracticeDraft | null) {
  if (owner) writeStore(keyOf(questionId), null);
  writeStore(keyOf(questionId, owner), draft?.essay ? JSON.stringify(draft) : null);
}
