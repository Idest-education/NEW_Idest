import { beforeEach, describe, expect, it, vi } from "vitest";
import { readDraft, saveDraft } from "./practice-draft";

const draft = { essay: "Some people think", left: 90_000 };

describe("practice drafts", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    });
  });

  it("keeps drafts apart by question and account", () => {
    saveDraft("q1", "an", draft);
    expect(readDraft("q1", "an")).toEqual(draft);
    expect(readDraft("q2", "an")).toBeNull();
    expect(readDraft("q1", "binh")).toBeNull();
  });

  it("carries a signed-out draft into the account, then drops the shared copy", () => {
    saveDraft("q1", undefined, draft);
    expect(readDraft("q1", "an")).toEqual(draft);
    saveDraft("q1", "an", draft);
    expect(readDraft("q1")).toBeNull();
  });

  it("clears on an empty or null draft, and ignores broken data", () => {
    saveDraft("q1", "an", draft);
    saveDraft("q1", "an", { essay: "", left: 1 });
    expect(readDraft("q1", "an")).toBeNull();
    localStorage.setItem("practice-draft:an:q1", "{oops");
    expect(readDraft("q1", "an")).toBeNull();
  });
});
