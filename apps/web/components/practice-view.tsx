"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import type { Question, TaskType } from "../lib/api";
import { shortDate, taskLabel } from "../lib/format";
import { useT } from "../lib/i18n";
import { pageWindow } from "../lib/pages";
import { useApi, useLoad } from "../lib/use-api";
import { Icon } from "./icon";
import { Mascot } from "./mascot";
import styles from "./practice-view.module.css";

const PER_PAGE = 12;
const NEW_FOR_MS = 7 * 24 * 60 * 60 * 1000;
type Sort = "popular" | "new";

/** The public question bank as cards: filter by task, search, sort, and page through. */
export function PracticeView() {
  const api = useApi();
  const t = useT().practice;
  const [taskType, setTaskType] = useState<TaskType | undefined>();
  const [sort, setSort] = useState<Sort>("popular");
  const [draft, setDraft] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [now] = useState(() => Date.now());
  const { data, error } = useLoad(`questions:${taskType}:${sort}:${q}:${page}`, () =>
    api.questions({ page, limit: PER_PAGE, taskType, q, sort }),
  );

  // Any change of what is listed starts again from page 1.
  const reset = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setPage(1);
  };
  const search = (e: FormEvent) => {
    e.preventDefault();
    reset(setQ)(draft.trim());
  };
  const goTo = (p: number) => {
    setPage(p);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div className="page">
      <header className={styles.hero}>
        <h1 className="page-title">{t.title}</h1>
        <p className="muted">{t.intro}</p>
        <form className={styles.search} role="search" onSubmit={search}>
          <Icon name="search" />
          <label className="sr-only" htmlFor="question-search">
            {t.search}
          </label>
          <input
            id="question-search"
            type="search"
            className={styles.searchInput}
            placeholder={t.searchPlaceholder}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            maxLength={200}
          />
          {q && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setDraft("");
                reset(setQ)("");
              }}
            >
              {t.clearSearch}
            </button>
          )}
          <button className="btn btn-primary btn-sm">{t.searchButton}</button>
        </form>
      </header>

      <div className={styles.controls}>
        <Segmented
          label={t.title}
          value={taskType ?? "all"}
          options={[
            ["all", t.all],
            ["task_1", taskLabel("task_1")],
            ["task_2", taskLabel("task_2")],
          ]}
          onChange={(v) => reset(setTaskType)(v === "all" ? undefined : (v as TaskType))}
        />
        <Segmented
          label={t.sortBy}
          value={sort}
          options={[
            ["popular", t.popular],
            ["new", t.newest],
          ]}
          onChange={(v) => reset(setSort)(v as Sort)}
          icon="sort"
        />
      </div>

      {error && !data && (
        <p className="alert alert-danger" role="alert">
          <Icon name="error" /> {error}
        </p>
      )}
      {!data && !error && (
        <div className={styles.grid}>
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className={`skeleton ${styles.skeleton}`} />
          ))}
        </div>
      )}
      {data && data.data.length === 0 && (
        <div className={styles.empty}>
          <Mascot mood="lost" size={96} />
          <p className={styles.emptyTitle}>{t.emptyTitle}</p>
          <p className="muted">{t.emptyBody}</p>
        </div>
      )}
      {data && data.data.length > 0 && (
        <>
          <p className="hint num" aria-live="polite">
            {t.showing((data.page - 1) * data.limit + 1, (data.page - 1) * data.limit + data.data.length, data.total)}
          </p>
          <ul className={styles.grid}>
            {data.data.map((question) => (
              <QuestionCard key={question.id} question={question} isNew={now - Date.parse(question.createdAt) < NEW_FOR_MS} />
            ))}
          </ul>
          <PageNumbers page={data.page} total={data.totalPages} onChange={goTo} />
        </>
      )}
    </div>
  );
}

function QuestionCard({ question, isNew }: { question: Question; isNew: boolean }) {
  const t = useT().practice;
  const href = `/practice/${question.id}`;
  return (
    <li className={styles.card}>
      {question.imageUrl && (
        <Link href={href} className={styles.thumb} tabIndex={-1} aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element -- remote chart from the API host */}
          <img src={question.imageUrl} alt="" loading="lazy" />
        </Link>
      )}
      <div className={styles.cardBody}>
        <div className="row">
          <span className={`chip ${question.taskType === "task_1" ? "chip-accent" : "chip-ok"}`}>{taskLabel(question.taskType)}</span>
          {question.imageUrl && (
            <span className="chip">
              <Icon name="image" /> {t.hasChart}
            </span>
          )}
          {isNew && <span className="chip chip-mark">{t.newBadge}</span>}
        </div>
        <Link href={href} className={styles.prompt}>
          {question.promptText}
        </Link>
      </div>
      <div className={styles.cardFoot}>
        <span className="hint">
          <Icon name="group" /> <span className="num">{t.answered(question.timesSeen)}</span>
          <span className={styles.dot}>·</span>
          {t.added(shortDate(question.createdAt))}
        </span>
        <Link href={href} className="btn btn-secondary btn-sm">
          <Icon name="edit_square" /> {t.practise}
        </Link>
      </div>
    </li>
  );
}

function Segmented({
  label,
  value,
  options,
  onChange,
  icon,
}: {
  label: string;
  value: string;
  options: [string, string][];
  onChange: (v: string) => void;
  icon?: string;
}) {
  return (
    <div className={styles.segmented} role="group" aria-label={label}>
      {icon && <Icon name={icon} />}
      {options.map(([v, text]) => (
        <button key={v} type="button" aria-pressed={value === v} className={styles.segment} onClick={() => onChange(v)}>
          {text}
        </button>
      ))}
    </div>
  );
}

function PageNumbers({ page, total, onChange }: { page: number; total: number; onChange: (p: number) => void }) {
  const t = useT().practice;
  if (total <= 1) return null;
  return (
    <nav className={styles.pages} aria-label={t.pages}>
      <button className="btn btn-secondary btn-sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        <Icon name="arrow_back" /> {t.prev}
      </button>
      {pageWindow(page, total).map((p, i) =>
        p === null ? (
          <span key={`gap${i}`} className="hint" aria-hidden="true">
            …
          </span>
        ) : (
          <button
            key={p}
            className={`${styles.pageBtn} num`}
            aria-current={p === page ? "page" : undefined}
            aria-label={t.page(p)}
            onClick={() => onChange(p)}
          >
            {p}
          </button>
        ),
      )}
      <button className="btn btn-secondary btn-sm" disabled={page >= total} onClick={() => onChange(page + 1)}>
        {t.next} <Icon name="arrow_forward" />
      </button>
    </nav>
  );
}
