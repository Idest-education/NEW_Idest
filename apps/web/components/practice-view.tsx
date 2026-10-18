"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import type { TaskType } from "../lib/api";
import { taskLabel } from "../lib/format";
import { useT } from "../lib/i18n";
import { useApi, useLoad } from "../lib/use-api";
import { Icon } from "./icon";
import { Io } from "./io";
import { PAGE_SIZE, Pager } from "./pager";
import styles from "./lists.module.css";

/** The public question bank, filterable by task and topic. */
export function PracticeView() {
  const api = useApi();
  const t = useT().practice;
  const [taskType, setTaskType] = useState<TaskType | undefined>();
  const [draft, setDraft] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const { data, error } = useLoad(`questions:${taskType}:${q}:${page}`, () =>
    api.questions({ page, limit: PAGE_SIZE, taskType, q }),
  );

  const search = (e: FormEvent) => {
    e.preventDefault();
    setQ(draft.trim());
    setPage(1);
  };
  const filter = (next?: TaskType) => {
    setTaskType(next);
    setPage(1);
  };

  return (
    <div className="page">
      <div className="stack" style={{ gap: 4 }}>
        <h1 className="page-title">{t.title}</h1>
        <p className="muted">{t.intro}</p>
      </div>

      <div className="row" style={{ justifyContent: "space-between" }}>
        <div className="row" role="group" aria-label={t.title}>
          {([undefined, "task_1", "task_2"] as const).map((k) => (
            <button
              key={k ?? "all"}
              className={`btn btn-sm ${taskType === k ? "btn-primary" : "btn-secondary"}`}
              aria-pressed={taskType === k}
              onClick={() => filter(k)}
            >
              {k ? taskLabel(k) : t.all}
            </button>
          ))}
        </div>
        <form className="row" role="search" onSubmit={search} style={{ flexWrap: "nowrap", flex: "1 1 260px", maxWidth: 420 }}>
          <label className="sr-only" htmlFor="question-search">
            {t.search}
          </label>
          <input
            id="question-search"
            className="input"
            type="search"
            placeholder={t.searchPlaceholder}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            maxLength={200}
            style={{ flex: 1, minWidth: 0 }}
          />
          <button className="btn btn-secondary btn-icon" aria-label={t.search}>
            <Icon name="search" />
          </button>
        </form>
      </div>

      {error && !data && (
        <p className="alert alert-danger" role="alert">
          <Icon name="error" /> {error}
        </p>
      )}
      {!data && !error && <div className="skeleton" style={{ height: 240 }} />}
      {data && data.data.length === 0 && (
        <div className={styles.empty}>
          <Io mood="lost" size={96} />
          <p className={styles.emptyTitle}>{t.emptyTitle}</p>
          <p className="muted">{t.emptyBody}</p>
        </div>
      )}
      {data && data.data.length > 0 && (
        <ul className={styles.list}>
          {data.data.map((question) => (
            <li key={question.id} className={styles.item}>
              <div className={styles.main}>
                <Link href={`/practice/${question.id}`} className={styles.title}>
                  {question.promptText}
                </Link>
                <span className="hint">
                  {taskLabel(question.taskType)} · <span className="num">{t.answered(question.timesSeen)}</span>
                </span>
              </div>
              {question.imageUrl && (
                <span className="chip">
                  <Icon name="image" /> {t.hasChart}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {data && <Pager page={data.page} totalPages={data.totalPages} onChange={setPage} />}
    </div>
  );
}
