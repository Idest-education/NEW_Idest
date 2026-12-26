"use client";

import { useT } from "../lib/i18n";
import { Icon } from "./icon";
import { useToast } from "./toast";

/** Copies the page a student opens to read their finalized result. `student` names the row for screen readers. */
export function CopyStudentLink({ id, student, className }: { id: string; student?: string; className?: string }) {
  const m = useT();
  const toast = useToast();
  const copy = async () => {
    const url = `${window.location.origin}/r/${id}`;
    try {
      await navigator.clipboard.writeText(url);
      toast(m.review.studentLinkCopied);
    } catch {
      toast(url, "info");
    }
  };
  return (
    <button
      type="button"
      className={`btn btn-ghost btn-sm ${className ?? ""}`}
      onClick={copy}
      aria-label={student ? `${m.review.studentLink}: ${student}` : undefined}
    >
      <Icon name="content_copy" /> {m.review.studentLink}
    </button>
  );
}
