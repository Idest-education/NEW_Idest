"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "./icon";
import { band, bandTone, isWorking, shortDate, taskLabel } from "../lib/format";
import { useT } from "../lib/i18n";
import { Mascot } from "./mascot";
import { PAGE_SIZE, Pager } from "./pager";
import { useApi, useLoad } from "../lib/use-api";
import styles from "./lists.module.css";

export function HistoryView() {
  const api = useApi();
  const [page, setPage] = useState(1);
  const m = useT();
  const t = m.history;
  const { data, error } = useLoad(`mine:${page}`, () => api.mine(page, PAGE_SIZE), (d) => d.data.some((g) => isWorking(g.status)));

  return (
    <div className="page">
      <div className="page-head">
        <h1 className="page-title">{t.title}</h1>
        <Link href="/" className="btn btn-primary">
          <Icon name="edit_square" /> {m.common.newGrading}
        </Link>
      </div>
      {error && !data && (
        <p className="alert alert-danger" role="alert">
          <Icon name="error" /> {error}
        </p>
      )}
      {!data && !error && <div className="skeleton" style={{ height: 240 }} />}
      {data && data.data.length === 0 && (
        <div className={styles.empty}>
          <Mascot mood="idle" size={96} />
          <p className={styles.emptyTitle}>{t.emptyTitle}</p>
          <p className="muted">{t.emptyBody}</p>
          <Link href="/" className="btn btn-primary">
            {m.common.gradeAnEssay}
          </Link>
        </div>
      )}
      {data && data.data.length > 0 && (
        <ul className={styles.list}>
          {data.data.map((g) => (
            <li key={g.id} className={styles.item}>
              <span className={`${styles.band} num ${g.aiScores ? `tone-${bandTone(g.aiScores.overall)}` : ""}`}>{band(g.aiScores?.overall)}</span>
              <div className={styles.main}>
                <Link href={`/r/${g.id}`} className={styles.title}>
                  {g.taskPrompt}
                </Link>
                <span className="hint">
                  {taskLabel(g.taskType)} · <span className="num">{m.common.words(g.wordCount)}</span> · {shortDate(g.submittedAt)}
                </span>
              </div>
              <span className={`chip ${g.status === "failed" ? "chip-danger" : g.status === "published" ? "chip-ok" : ""}`}>
                {m.status[g.status]}
              </span>
              <Link href={`/review/${g.id}`} className="btn btn-ghost btn-sm">
                {t.review}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {data && <Pager page={data.page} totalPages={data.totalPages} onChange={setPage} />}
    </div>
  );
}
