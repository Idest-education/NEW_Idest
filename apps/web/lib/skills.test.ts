import { describe, expect, it } from "vitest";
import { CRITERIA } from "./api";
import { en } from "./messages/en";
import { partKeys } from "./skills";

describe("partKeys", () => {
  it("gives every criterion labelled parts, with no part used twice", () => {
    const all = CRITERIA.flatMap((c) => [...partKeys(c.key, "task_1"), ...partKeys(c.key, "task_2")]);
    expect(all.filter((k) => !en.skills.parts[k])).toEqual([]);
    expect(new Set(all).size).toBe(Object.keys(en.skills.parts).length);
  });
});
