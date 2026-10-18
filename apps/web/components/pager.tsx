"use client";

import { useT } from "../lib/i18n";

export { PAGE_SIZE, pageOf } from "../lib/format";

/** Newer / Older buttons with "Page x of y". Renders nothing for a single page. */
export function Pager({ page, totalPages, onChange }: { page: number; totalPages: number; onChange: (p: number) => void }) {
  const t = useT().pager;
  if (totalPages <= 1) return null;
  return (
    <nav className="row" aria-label={t.aria} style={{ justifyContent: "center" }}>
      <button className="btn btn-secondary btn-sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        {t.newer}
      </button>
      <span className="hint num" aria-live="polite">
        {t.pageOf(page, totalPages)}
      </span>
      <button className="btn btn-secondary btn-sm" disabled={page >= totalPages} onClick={() => onChange(page + 1)}>
        {t.older}
      </button>
    </nav>
  );
}
