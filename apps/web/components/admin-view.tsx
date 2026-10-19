"use client";

import { useState } from "react";
import { CRITERIA, describeError } from "../lib/api";
import { saveBlob } from "../lib/format";
import { useApi, useLoad } from "../lib/use-api";
import { useT } from "../lib/i18n";
import { Icon } from "./icon";
import styles from "./admin-view.module.css";

const pct = (n: number | null) => (n === null ? "—" : `${Math.round(n * 100)}%`);
const secs = (n: number | null) => (n === null ? "—" : n < 90 ? `${Math.round(n)} s` : `${(n / 60).toFixed(1)} min`);
const num = (n: number | null) => (n === null ? "—" : n.toFixed(2));

export function AdminView() {
  const api = useApi();
  const overview = useLoad("overview", api.overview);
  const health = useLoad("health", api.scoringHealth);
  const [exporting, setExporting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const t = useT().admin;

  const exportAs = async (format: "csv" | "jsonl") => {
    setExporting(format);
    setError(null);
    try {
      const { blob, fileName } = await api.exportAnalytics(format);
      saveBlob(blob, fileName);
    } catch (err) {
      setError(describeError(err));
    } finally {
      setExporting(null);
    }
  };

  const o = overview.data;
  return (
    <div className="page">
      <div className="page-head">
        <h1 className="page-title">{t.title}</h1>
        <div className="row">
          <button className="btn btn-secondary" onClick={() => exportAs("csv")} disabled={exporting !== null}>
            <Icon name="download" /> {exporting === "csv" ? t.exporting : t.exportCsv}
          </button>
          <button className="btn btn-secondary" onClick={() => exportAs("jsonl")} disabled={exporting !== null}>
            <Icon name="download" /> {exporting === "jsonl" ? t.exporting : t.exportJsonl}
          </button>
        </div>
      </div>
      {(error || overview.error) && (
        <p className="alert alert-danger" role="alert">
          <Icon name="error" /> {error ?? overview.error}
        </p>
      )}
      {!o && !overview.error && <div className="skeleton" style={{ height: 200 }} />}
      {o && (
        <>
          <section aria-label={t.agreement} className={styles.tiles}>
            <Tile label={t.finalized} value={String(o.totals.publishedCount)} />
            <Tile label={t.withEdit} value={String(o.totals.submissionsWithRevision)} />
            <Tile label={t.changedBand} value={pct(o.agreement.overrideRate)} />
            <Tile label={t.tagged} value={pct(o.process.reasonTaggedRate)} />
            <Tile label={t.reviewTime} value={secs(o.process.meanReviewDurationSeconds)} />
          </section>
          <section aria-label={t.scoring} className={styles.tiles}>
            <Tile label={t.attempts} value={String(o.scoring.attempts)} />
            <Tile label={t.failureRate} value={pct(o.scoring.failureRate)} />
            <Tile label={t.retries} value={String(o.scoring.retries)} />
            <Tile label={t.queueTime} value={secs(o.scoring.meanQueueLatencySeconds)} />
            <Tile label={t.scoreTime} value={secs(o.scoring.meanScoringLatencySeconds)} />
          </section>
          <section className="card stack">
            <h2 className={styles.h2}>{t.gap}</h2>
            <dl className={styles.deltas}>
              {[...CRITERIA, { key: "overall" as const, short: t.overall, name: t.overall }].map((c) => (
                <div key={c.key}>
                  <dt>{c.short}</dt>
                  <dd className="num">{num(o.agreement.meanAbsDelta[c.key])}</dd>
                </div>
              ))}
            </dl>
          </section>
        </>
      )}
      <section className="card stack" aria-labelledby="health-h">
        <h2 id="health-h" className={styles.h2}>
          {t.health}
        </h2>
        {health.error && <p className="muted">{health.error}</p>}
        {health.data?.length === 0 && <p className="muted">{t.noScoring}</p>}
        {health.data && health.data.length > 0 && (
          <div className={styles.scroll}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">{t.day}</th>
                  <th scope="col">{t.model}</th>
                  <th scope="col">{t.attempts}</th>
                  <th scope="col">{t.done}</th>
                  <th scope="col">{t.failed}</th>
                  <th scope="col">{t.retries}</th>
                  <th scope="col">{t.queue}</th>
                </tr>
              </thead>
              <tbody>
                {health.data.map((r) => (
                  <tr key={`${r.day}${r.modelName}${r.modelVersion}`} className="num">
                    <td>{r.day.slice(0, 10)}</td>
                    <td>
                      {r.modelName} <span className="hint">{r.modelVersion}</span>
                    </td>
                    <td>{r.attempts}</td>
                    <td>{r.completions}</td>
                    <td>{r.failures}</td>
                    <td>{r.retries}</td>
                    <td>{secs(r.meanQueueLatencySeconds)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <ActivityCard />
      <SurveyCard />
    </div>
  );
}

function ActivityCard() {
  const api = useApi();
  const { data, error } = useLoad("activity", () => api.admin.activity(30));
  const m = useT();
  const t = m.adminPortal.activity;
  const sources = ["public", "batch", "assignment"] as const;
  return (
    <section className="card stack" aria-labelledby="activity-h">
      <h2 id="activity-h" className={styles.h2}>
        {t.title(data?.days ?? 30)}
      </h2>
      {error && <p className="muted">{error}</p>}
      {data && (
        <>
          <div className={styles.tiles}>
            <Tile label={t.activeTeachers} value={String(data.activeTeachers)} />
            <Tile label={t.examsTaken} value={String(data.examsTaken)} />
            <Tile label={t.anonymousGradings} value={String(data.anonymousGradings)} />
            <Tile label={t.signups} value={String(Object.values(data.signupsByRole).reduce((a, b) => a + (b ?? 0), 0))} />
            {(["teacher", "learner", "admin"] as const).map((r) => (
              <Tile key={r} label={t.users(m.role[r])} value={String(data.usersByRole[r] ?? 0)} />
            ))}
          </div>
          {data.gradingsPerDay.length > 0 && (
            <div className={styles.scroll}>
              <table className={styles.table}>
                <caption className="sr-only">{t.perDay}</caption>
                <thead>
                  <tr>
                    <th scope="col">{t.day}</th>
                    {sources.map((s) => (
                      <th key={s} scope="col">
                        {t.sources[s]}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {[...data.gradingsPerDay].reverse().map((d) => (
                    <tr key={d.day} className="num">
                      <td>{d.day}</td>
                      {sources.map((s) => (
                        <td key={s}>{d[s] ?? 0}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function SurveyCard() {
  const api = useApi();
  const { data, error } = useLoad("survey", api.admin.survey);
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const t = useT().adminPortal.survey;

  const exportAs = async (format: "csv" | "sps") => {
    setBusy(format);
    setFailed(null);
    try {
      const { blob, fileName } = await api.exportFeedback(format);
      saveBlob(blob, fileName);
    } catch (err) {
      setFailed(describeError(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="card stack" aria-labelledby="survey-h">
      <div className="page-head">
        <h2 id="survey-h" className={styles.h2}>
          {t.title}
        </h2>
        <div className="row">
          <button className="btn btn-secondary btn-sm" onClick={() => exportAs("csv")} disabled={busy !== null}>
            <Icon name="download" /> {t.exportCsv}
          </button>
          <button className="btn btn-secondary btn-sm" onClick={() => exportAs("sps")} disabled={busy !== null}>
            <Icon name="download" /> {t.exportSps}
          </button>
        </div>
      </div>
      {(failed ?? error) && <p className="muted">{failed ?? error}</p>}
      {data && (
        <div className={styles.scroll}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col" />
                <th scope="col">{t.responses}</th>
                <th scope="col">{t.umux}</th>
                <th scope="col">{t.nps}</th>
              </tr>
            </thead>
            <tbody>
              {(["all", "teacher", "student"] as const).map((g) => (
                <tr key={g} className="num">
                  <th scope="row">{t.group[g]}</th>
                  <td>{data[g].responses}</td>
                  <td>{data[g].umuxLite ?? "—"}</td>
                  <td>{data[g].nps ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className={styles.tile}>
      <span className={`${styles.value} num`}>{value}</span>
      <span className="hint">{label}</span>
    </div>
  );
}
