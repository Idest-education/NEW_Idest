"use client";

import Link from "next/link";
import { useState } from "react";
import { CRITERIA, criterionName, type TaskType } from "../lib/api";
import { band, bandTone, shortDate, taskLabel } from "../lib/format";
import { useT } from "../lib/i18n";
import { progressStats, RECENT, type ProgressPoint } from "../lib/progress";
import { useApi, useLoad } from "../lib/use-api";
import { Icon } from "./icon";
import { Mascot } from "./mascot";
import styles from "./progress-view.module.css";

/** A learner's band over time, overall and per criterion. */
export function ProgressView() {
  const api = useApi();
  const m = useT();
  const t = m.progress;
  const [taskType, setTaskType] = useState<TaskType | undefined>();
  const { data, error } = useLoad("progress", api.progress);

  const points = (data ?? []).filter((p) => !taskType || p.taskType === taskType);
  const s = progressStats(points);
  // Task Achievement and Task Response share a key; name it for the task shown.
  const nameOf = (c: (typeof CRITERIA)[number]) => criterionName(c, taskType ?? "task_2").name;

  return (
    <div className="page">
      <div className="page-head">
        <h1 className="page-title">{t.title}</h1>
        <div className="row" role="group" aria-label={t.title}>
          {([undefined, "task_1", "task_2"] as const).map((k) => (
            <button
              key={k ?? "all"}
              className={`btn btn-sm ${taskType === k ? "btn-primary" : "btn-secondary"}`}
              aria-pressed={taskType === k}
              onClick={() => setTaskType(k)}
            >
              {k ? taskLabel(k) : m.practice.all}
            </button>
          ))}
        </div>
      </div>

      {error && !data && (
        <p className="alert alert-danger" role="alert">
          <Icon name="error" /> {error}
        </p>
      )}
      {!data && !error && <div className="skeleton" style={{ height: 320 }} />}
      {data && points.length === 0 && (
        <div className={styles.empty}>
          <Mascot mood="idle" size={96} />
          <p className={styles.emptyTitle}>{t.emptyTitle}</p>
          <p className="muted">{t.emptyBody}</p>
          <Link href="/practice" className="btn btn-primary">
            {t.practise}
          </Link>
        </div>
      )}
      {data && points.length > 0 && (
        <>
          <div className={styles.tiles}>
            <div className="card">
              <p className="hint">{t.recentAvg(Math.min(RECENT, s.count))}</p>
              <p className={`${styles.big} num tone-${bandTone(s.recentAvg!)}`}>{band(s.recentAvg)}</p>
              {s.change !== null && (
                <p className={`hint num ${s.change > 0 ? styles.up : s.change < 0 ? styles.down : ""}`}>
                  {t.change(s.change)}
                </p>
              )}
            </div>
            <div className="card">
              <p className="hint">{t.graded}</p>
              <p className={`${styles.big} num`}>{s.count}</p>
            </div>
            {s.weakest && (
              <div className="card">
                <p className="hint">{t.weakest}</p>
                <p className={styles.weakest}>{nameOf(CRITERIA.find((c) => c.key === s.weakest!.key)!)}</p>
                <p className="hint num">{t.avg(band(s.weakest.avg))}</p>
              </div>
            )}
          </div>

          <section className="card stack">
            <h2 className={styles.h2}>{t.overall}</h2>
            <Chart points={points} pick={(p) => p.scores.overall} height={200} label={t.chartLabel} />
            {points.length < 2 && <p className="hint">{t.needMore}</p>}
          </section>

          <section className="card stack">
            <h2 className={styles.h2}>{t.byCriterion}</h2>
            <ul className={styles.criteria}>
              {CRITERIA.map((c) => (
                <li key={c.key}>
                  <span className={styles.critName}>{nameOf(c)}</span>
                  <span className="num">{band(s.byCriterion.find((x) => x.key === c.key)?.avg)}</span>
                  <Chart points={points} pick={(p) => p.scores[c.key]} height={48} label={nameOf(c)} bare />
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}

const W = 640;

/** Line of one score per essay, oldest left. `bare` drops the grid and labels for small multiples. */
function Chart({
  points,
  pick,
  height,
  label,
  bare,
}: {
  points: ProgressPoint[];
  pick: (p: ProgressPoint) => number;
  height: number;
  label: string;
  bare?: boolean;
}) {
  const values = points.map(pick);
  // Half-band steps, padded by half a band, within 0–9.
  const lo = Math.max(0, Math.floor(Math.min(...values) * 2) / 2 - 0.5);
  const hi = Math.min(9, Math.ceil(Math.max(...values) * 2) / 2 + 0.5);
  const left = bare ? 4 : 36;
  const top = 8;
  const bottom = bare ? 4 : 22;
  const x = (i: number) => left + (values.length === 1 ? (W - left - 8) / 2 : (i * (W - left - 8)) / (values.length - 1));
  const y = (v: number) => top + ((hi - v) / (hi - lo)) * (height - top - bottom);
  const line = values.map((v, i) => `${x(i)},${y(v)}`).join(" ");
  // Whole bands inside the range; every other one when the range is wide.
  const step = hi - lo > 5 ? 2 : 1;
  const ticks = Array.from({ length: Math.floor(hi) - Math.ceil(lo) + 1 }, (_, i) => Math.ceil(lo) + i).filter((v) => v % step === 0);

  return (
    <svg
      viewBox={`0 0 ${W} ${height}`}
      className={styles.chart}
      role="img"
      aria-label={`${label}: ${values.map((v) => band(v)).join(", ")}`}
    >
      {!bare &&
        ticks.map((v) => (
          <g key={v}>
            <line x1={left} x2={W - 8} y1={y(v)} y2={y(v)} className={styles.grid} />
            <text x={0} y={y(v) + 4} className={styles.axis}>
              {band(v)}
            </text>
          </g>
        ))}
      {!bare && (
        <>
          <text x={left} y={height - 4} className={styles.axis}>
            {shortDate(points[0]!.submittedAt)}
          </text>
          <text x={W - 8} y={height - 4} className={styles.axis} textAnchor="end">
            {shortDate(points[points.length - 1]!.submittedAt)}
          </text>
        </>
      )}
      <polyline points={line} className={styles.line} />
      <circle cx={x(values.length - 1)} cy={y(values[values.length - 1]!)} r={bare ? 3 : 5} className={styles.dot} />
    </svg>
  );
}
