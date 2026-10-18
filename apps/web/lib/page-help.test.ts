import { describe, expect, it } from "vitest";
import { helpTopicFor } from "./page-help";

describe("helpTopicFor", () => {
  it.each([
    ["/", "home"],
    ["/practice", "practice"],
    ["/practice/abc", "practiceWrite"],
    ["/batches", "batches"],
    ["/batches/new", "newBatch"],
    ["/batches/abc", "batch"],
    ["/graders/new", "graderEdit"],
    ["/exams/new", "newExam"],
    ["/exams/abc", "exam"],
    ["/x/token", "examTaker"],
    ["/sign-up/verify-email-address", "signUp"],
    ["/nowhere", "general"],
  ])("%s → %s", (path, topic) => {
    expect(helpTopicFor(path)).toBe(topic);
  });
});
