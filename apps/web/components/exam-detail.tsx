"use client";

import Link from "next/link";
import { useState } from "react";
import { describeError, type ExamAttemptSummary } from "../lib/api";
import { dateTime, taskLabel } from "../lib/format";
import { useT } from "../lib/i18n";
import { useApi, useLoad } from "../lib/use-api";
import { Icon } from "./icon";
import { useToast } from "./toast";
import styles from "./lists.module.css";

/** One exam: its link, who is taking it, and every taker's flags. Grades live in the exam's batch. */
export function ExamDetail({ id }: { id: string }) {
  const api = useApi();
  const toast = useToast();
  const m = useT();
  const t = m.exams;
  const [version, setVersion] = useState(0);
  // Refresh while anyone is still writing.
  const { data, error } = useLoad(`exam:${id}:${version}`, () => api.exam(id), (d) => d.attempts.some((a) => !a.submittedAt), 10_000);

  if (error && !data)
    return (
      <div className="page">
        <p className="alert alert-danger" role="alert">
          <Icon name="error" /> {error}
        </p>
      </div>
    );
  if (!data) return <div className="page skeleton" style={{ height: 320 }} />;

  const link = `${window.location.origin}/x/${data.token}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast(t.copied);
    } catch {
      toast(link);
    }
  };
  const close = async () => {
    try {
      await api.closeExam(id);
      setVersion((v) => v + 1);
    } catch (err) {
      toast(describeError(err));
    }
  };

  return (
    <div className="page">
      <div className="page-head">
        <div className="stack" style={{ gap: 4 }}>
          <h1 className="page-title">{data.title}</h1>
          <p className="hint">
            {[data.task1Prompt && taskLabel("task_1"), data.task2Prompt && taskLabel("task_2")].filter(Boolean).join(" + ")} ·{" "}
            {t.minutesShort(data.durationMinutes)} · {data.violationLimit ? t.limitShort(data.violationLimit) : t.flagOnlyShort}
          </p>
        </div>
        <Link href={`/batches/${data.batchId}`} className="btn btn-primary">
          <Icon name="stacks" /> {t.grades}
        </Link>
      </div>

      <section className="card stack" aria-label={t.link}>
        <p className="label">{data.closedAt ? t.closedNote : t.shareLink}</p>
        <div className="row">
          <code className="num" style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>
            {link}
          </code>
          <button className="btn btn-secondary btn-sm" onClick={copy}>
            <Icon name="content_copy" /> {t.copy}
          </button>
          {!data.closedAt && (
            <button className="btn btn-ghost btn-sm" onClick={close}>
              <Icon name="lock" /> {t.close}
            </button>
          )}
        </div>
      </section>

      <h2 style={{ fontWeight: 700 }}>{t.takersTitle(data.attempts.length)}</h2>
      {data.attempts.length === 0 ? (
        <p className="muted">{t.noTakers}</p>
      ) : (
        <ul className={styles.list}>
          {data.attempts.map((a) => (
            <Attempt key={a.id} a={a} />
          ))}
        </ul>
      )}
    </div>
  );
}

function Attempt({ a }: { a: ExamAttemptSummary }) {
  const t = useT().exams;
  const kinds = useT().exam.kinds;
  const counts = a.violations.reduce<Record<string, number>>((c, v) => ({ ...c, [v.type]: (c[v.type] ?? 0) + 1 }), {});
  return (
    <li className={styles.item}>
      <div className={styles.main}>
        <span className={styles.title}>{a.takerName}</span>
        <span className="hint">
          {t.started(dateTime(a.startedAt))} ·{" "}
          {a.submittedAt ? t.handedIn(dateTime(a.submittedAt), t.reasons[a.submitReason ?? "taker"]) : t.writing}
        </span>
        {a.violationCount > 0 && (
          <span className="hint">
            {Object.entries(counts)
              .map(([k, n]) => `${kinds[k as keyof typeof kinds]} ×${n}`)
              .join(" · ")}
          </span>
        )}
      </div>
      <span className={`chip ${a.violationCount ? "chip-danger" : "chip-ok"}`}>
        <Icon name="flag" /> {a.violationCount}
      </span>
    </li>
  );
}
