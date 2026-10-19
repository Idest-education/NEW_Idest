"use client";

import Link from "next/link";
import { shortDate } from "../lib/format";
import { useT } from "../lib/i18n";
import { useApi, useLoad } from "../lib/use-api";
import { Icon } from "./icon";
import { Mascot } from "./mascot";
import styles from "./lists.module.css";

/** The teacher's exams, newest first. */
export function ExamsView() {
  const api = useApi();
  const t = useT().exams;
  const { data, error } = useLoad("exams", api.exams);

  return (
    <div className="page">
      <div className="page-head">
        <h1 className="page-title">{t.listTitle}</h1>
        <Link href="/exams/new" className="btn btn-primary">
          <Icon name="add" /> {t.create}
        </Link>
      </div>
      {error && !data && (
        <p className="alert alert-danger" role="alert">
          <Icon name="error" /> {error}
        </p>
      )}
      {!data && !error && <div className="skeleton" style={{ height: 200 }} />}
      {data && data.length === 0 && (
        <div className={styles.empty}>
          <Mascot mood="idle" size={96} />
          <p className={styles.emptyTitle}>{t.emptyTitle}</p>
          <p className="muted">{t.emptyBody}</p>
        </div>
      )}
      {data && data.length > 0 && (
        <ul className={styles.list}>
          {data.map((e) => (
            <li key={e.id} className={styles.item}>
              <div className={styles.main}>
                <Link href={`/exams/${e.id}`} className={styles.title}>
                  {e.title}
                </Link>
                <span className="hint">
                  {shortDate(e.createdAt)} · {t.minutesShort(e.durationMinutes)} · <span className="num">{t.takers(e.attemptCount ?? 0)}</span>
                </span>
              </div>
              <span className={`chip ${e.closedAt ? "" : "chip-ok"}`}>{e.closedAt ? t.closed : t.open}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
