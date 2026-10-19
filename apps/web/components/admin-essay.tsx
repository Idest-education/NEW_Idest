"use client";

import Link from "next/link";
import { band, dateTime, taskLabel } from "../lib/format";
import { useApi, useLoad } from "../lib/use-api";
import { useT } from "../lib/i18n";
import { Assessment } from "./assessment";
import { Icon } from "./icon";
import styles from "./admin-view.module.css";

/** Any essay, read-only. Admins read; only teachers change scores. */
export function AdminEssay({ id }: { id: string }) {
  const api = useApi();
  const { data: s, error } = useLoad(`admin-essay:${id}`, () => api.admin.submission(id));
  const m = useT();
  const t = m.adminPortal.essay;

  if (error) {
    return (
      <div className="page">
        <p className="alert alert-danger" role="alert">
          <Icon name="error" /> {error}
        </p>
      </div>
    );
  }
  if (!s) return <div className="page"><div className="skeleton" style={{ height: 320 }} /></div>;

  const writer = s.owner ?? s.student;
  const live = s.publishedResults.find((p) => !p.unpublishedAt);
  const ai = s.scoringResults.find((r) => r.status === "completed") ?? s.scoringResults[0];
  const shown = live
    ? { scores: live.finalScores, feedback: live.finalFeedback, by: "teacher" as const }
    : ai?.scores
      ? { scores: ai.scores, feedback: ai.feedback, by: "ai" as const }
      : null;

  return (
    <div className="page">
      <div className="page-head">
        <div className="stack" style={{ gap: 4 }}>
          <h1 className="page-title">{t.title}</h1>
          <p className="hint">
            {writer ? (
              <Link href={`/admin/users/${writer.id}`}>{t.by(writer.email)}</Link>
            ) : (
              t.anonymous
            )}{" "}
            · {taskLabel(s.taskType)} · {m.common.words(s.wordCount)} · {dateTime(s.submittedAt)}
          </p>
        </div>
        <span className="chip">{m.status[s.status]}</span>
      </div>
      <p className="hint">
        <Icon name="visibility" /> {t.logged}
      </p>

      <section className="card stack">
        <h2 className={styles.h2}>{t.prompt}</h2>
        <p className={styles.prose}>{s.taskPrompt}</p>
        {s.taskImageUrl && (
          // eslint-disable-next-line @next/next/no-img-element -- remote chart from the API host
          <img src={s.taskImageUrl} alt={m.common.chartAlt} style={{ maxWidth: "100%", borderRadius: 8 }} />
        )}
      </section>

      <section className="card stack">
        <h2 className={styles.h2}>{t.essay}</h2>
        <p className={styles.prose}>{s.essayText}</p>
      </section>

      {shown && (
        <section className="stack">
          <h2 className={styles.h2}>{t.shown}</h2>
          <Assessment scores={shown.scores} feedback={shown.feedback} by={shown.by} taskType={s.taskType} grader={s.grader} />
        </section>
      )}

      <History
        title={t.aiResults}
        rows={s.scoringResults.map((r) => ({ id: r.id, at: r.createdAt, overall: r.scores?.overall, note: r.status }))}
      />
      <History
        title={t.revisions}
        rows={s.scoreRevisions.map((r) => ({
          id: r.id,
          at: r.createdAt,
          overall: r.finalScores.overall,
          note: [t.revision(r.revisionNumber), r.revisionNote].filter(Boolean).join(" · "),
        }))}
      />
      <History
        title={t.published}
        rows={s.publishedResults.map((p) => ({
          id: p.id,
          at: p.publishedAt,
          overall: p.finalScores.overall,
          note: p.unpublishedAt ? `${t.takenBack} ${dateTime(p.unpublishedAt)}` : "",
        }))}
      />

      {s.chatTurns.length > 0 && (
        <section className="card stack">
          <h2 className={styles.h2}>{t.chat}</h2>
          {s.chatTurns.map((c) => (
            <div key={c.id} className="stack" style={{ gap: 4 }}>
              <strong>{c.question}</strong>
              <p className={`${styles.prose} muted`}>{c.answer ?? m.status.queued}</p>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}

function History({ title, rows }: { title: string; rows: { id: string; at: string; overall?: number; note: string }[] }) {
  const m = useT().adminPortal;
  return (
    <section className="card stack">
      <h2 className={styles.h2}>{title}</h2>
      {rows.length === 0 ? (
        <p className="muted">{m.none}</p>
      ) : (
        <div className={styles.scroll}>
          <table className={styles.table}>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="num">{dateTime(r.at)}</td>
                  <td className="num">{band(r.overall)}</td>
                  <td className={styles.wrap}>{r.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
