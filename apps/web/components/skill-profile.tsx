"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { CRITERIA, criterionName, type CriterionKey, type TaskType } from "../lib/api";
import { band } from "../lib/format";
import { useLocale, useT } from "../lib/i18n";
import { MIN_ESSAYS, partKeys, type ErrorKey, type LearnerProfile, type PartKey, type SkillNote } from "../lib/skills";
import { useApi, useLoad } from "../lib/use-api";
import { Icon } from "./icon";
import { useAccount } from "./session";
import styles from "./skill-profile.module.css";

/** The signed-in learner's writing profile; nothing is loaded for other roles. */
export function useSkillProfile() {
  const api = useApi();
  const { profile } = useAccount();
  return useLoad(profile?.role === "learner" ? "skills" : null, api.skillProfile).data;
}

export function FixFirst({ skills }: { skills: LearnerProfile }) {
  const t = useT().skills;
  const top = skills.errors.find((e) => e.skill === skills.focus);
  if (!top) return null;
  return (
    <section className={styles.focus}>
      <div>
        <p>{t.fixFirst}</p>
        <h2 className={styles.focusTitle}>{t.errors[top.skill].name}</h2>
        <p className="num">{t.fixDetail(top.essays, top.window, top.times)}</p>
      </div>
      <Link href="/practice" className="btn btn-primary">
        {t.practise}
      </Link>
    </section>
  );
}

/** Four bands; choosing one opens the radar of what it is made of. */
export function Criteria({
  averages,
  skills,
  taskType,
}: {
  averages: { key: CriterionKey; avg: number | null }[];
  skills?: LearnerProfile;
  taskType: TaskType;
}) {
  const t = useT().skills;
  const [open, setOpen] = useState<CriterionKey>("task_response");
  const parts = partKeys(open, taskType).flatMap((key) => {
    const r = skills?.parts[key];
    return r ? [{ key, ...r }] : [];
  });
  const lowest = Math.min(...parts.map((p) => p.now));

  return (
    <section className="card stack">
      <h2 className={styles.h2}>{t.criteria}</h2>
      {parts.length > 0 && <p className="hint">{t.criteriaHint}</p>}
      <div className={styles.pick} role="group" aria-label={t.criteria}>
        {CRITERIA.map((c) => (
          <button key={c.key} type="button" aria-pressed={open === c.key} onClick={() => setOpen(c.key)}>
            {criterionName(c, taskType).name}
            <b className="num">{band(averages.find((a) => a.key === c.key)?.avg)}</b>
          </button>
        ))}
      </div>
      {parts.length > 0 && (
        <>
          <div className={styles.sub}>
            {parts.length >= 3 ? (
              <div>
                <Radar parts={parts} />
                <p className={styles.key}>
                  <span>
                    <i /> {t.now}
                  </span>
                  {parts.every((p) => p.before !== null) && (
                    <span>
                      <i className={styles.dashed} /> {t.before}
                    </span>
                  )}
                </p>
              </div>
            ) : null}
            <ul className={styles.parts} aria-live="polite">
              {parts.map((p) => (
                <li key={p.key}>
                  <b>{t.parts[p.key].name}</b>
                  <span className="num">
                    {p.now === lowest && p.now < 4 ? (
                      <span className="chip chip-mark">{t.weakest}</span>
                    ) : p.now >= 4 ? (
                      <span className="chip chip-ok">{t.strong}</span>
                    ) : null}{" "}
                    <b>{p.now.toFixed(1)}</b>
                  </span>
                  <span className={`hint ${styles.question}`}>{t.parts[p.key].question}</span>
                </li>
              ))}
            </ul>
          </div>
          <p className="hint">{t.rated}</p>
        </>
      )}
    </section>
  );
}

const HEIGHT = 310;

/** Rings are ratings 1 to 5, the centre is 0. Drawn at the box's real width so labels stay readable. */
function Radar({ parts }: { parts: { key: PartKey; now: number; before: number | null }[] }) {
  const t = useT().skills;
  const ref = useRef<SVGSVGElement>(null);
  const [width, setWidth] = useState(360);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width));
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);

  const n = parts.length;
  const radius = Math.max(40, Math.min(112, width / 2 - (width < 360 ? 42 : 92)));
  const cx = width / 2;
  const cy = 166;
  const angle = (i: number) => ((i * 360) / n - 90) * (Math.PI / 180);
  const point = (i: number, v: number) =>
    [cx + (v / 5) * radius * Math.cos(angle(i)), cy + (v / 5) * radius * Math.sin(angle(i))] as const;
  const polygon = (values: number[]) => values.map((v, i) => point(i, v).join(",")).join(" ");

  return (
    <svg
      ref={ref}
      className={styles.radar}
      height={HEIGHT}
      viewBox={`0 0 ${width} ${HEIGHT}`}
      role="img"
      aria-label={parts.map((p) => `${t.parts[p.key].name} ${p.now.toFixed(1)}`).join(", ")}
    >
      {[1, 2, 3, 4, 5].map((ring) => (
        <polygon key={ring} className={styles.ring} points={polygon(parts.map(() => ring))} />
      ))}
      {parts.every((p) => p.before !== null) && (
        <polygon className={styles.old} points={polygon(parts.map((p) => p.before!))} />
      )}
      <polygon className={styles.shape} points={polygon(parts.map((p) => p.now))} />
      {parts.map((p, i) => {
        const [x, y] = point(i, p.now);
        const [ex, ey] = point(i, 5);
        const side = Math.cos(angle(i));
        const name = t.parts[p.key].name;
        const cut = name.lastIndexOf(" ");
        const lines = cut < 0 ? [name] : [name.slice(0, cut), name.slice(cut + 1)];
        const wide = width >= 360;
        const anchor = wide && side > 0.5 ? "start" : wide && side < -0.5 ? "end" : "middle";
        const lx = ex + (anchor === "start" ? 10 : anchor === "end" ? -10 : 0);
        const ly = Math.sin(angle(i)) < -0.9 ? ey - 26 : Math.sin(angle(i)) > 0.5 ? ey + 22 : ey - (wide ? 4 : 30);
        return (
          <g key={p.key}>
            <circle className={styles.dot} cx={x} cy={y} r={4.5} />
            <text className={styles.label} textAnchor={anchor}>
              {lines.map((line, k) => (
                <tspan key={line} x={lx} y={ly + k * 16}>
                  {line}
                </tspan>
              ))}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/** How the learner writes, then the mistakes that come back, each with its own sentences. */
export function Habits({ skills }: { skills: LearnerProfile }) {
  const t = useT().skills;
  const { locale } = useLocale();

  if (skills.analysed < MIN_ESSAYS) {
    const left = MIN_ESSAYS - skills.analysed;
    return (
      <section className="card stack">
        <h2 className={styles.h2}>{t.moreTitle(left)}</h2>
        <p>{t.moreBody}</p>
      </section>
    );
  }
  return (
    <>
      {skills.description && (
        <section className="card stack">
          <h2 className={styles.h2}>{t.how}</h2>
          <p className={styles.description}>{skills.description[locale]}</p>
          <p className="hint">{t.howNote}</p>
        </section>
      )}
      <section className="card stack">
        <h2 className={styles.h2}>{t.mistakes}</h2>
        {skills.errors.length === 0 ? (
          <p className="muted">{t.noMistakes}</p>
        ) : (
          <>
            <p className="hint">{t.mistakesHint}</p>
            <div>
              {skills.errors.map((e) => (
                <details key={e.skill} className={styles.skill}>
                  <summary>
                    <b>{t.errors[e.skill].name}</b>
                    {e.status && (
                      <span className={`chip ${e.status === "work_on" ? "chip-mark" : e.status === "improving" ? "chip-accent" : ""}`}>
                        {t.status[e.status]}
                      </span>
                    )}
                    <span className={`${styles.cells} num`} role="img" aria-label={e.counts.join(", ")}>
                      {e.counts.map((c, i) => (
                        <span key={i} data-level={c > 2 ? "high" : c > 0 ? "some" : undefined}>
                          {c}
                        </span>
                      ))}
                    </span>
                  </summary>
                  <ul className={styles.quotes}>
                    {e.examples.map((x, i) => (
                      <li key={i}>
                        <q>{x.quote}</q>
                        <br />
                        <b>{t.better}</b> {x.fix}
                        <br />
                        <Link href={`/r/${x.submissionId}`} className="hint">
                          {t.openEssay}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </details>
              ))}
            </div>
          </>
        )}
      </section>
      {skills.fixed.length > 0 && (
        <section className="card stack">
          <h2 className={styles.h2}>{t.fixed}</h2>
          <ul className={styles.fixes}>
            {skills.fixed.map((f) => (
              <li key={f.skill}>
                <div>
                  <b>{t.errors[f.skill].name}</b>
                  <p className="hint num">{t.fixedDetail(f.cleanFor, f.essays)}</p>
                </div>
                <span className="chip chip-ok">{t.fixed}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

/** On a graded essay: the learner's recurring mistake in this essay, hint first. */
export function EssayNote({ id }: { id: string }) {
  const api = useApi();
  const t = useT().skills;
  // The analysis lands a little after the score.
  const { data } = useLoad<SkillNote>(`note:${id}`, () => api.skillNote(id), (n) => n.status === "pending", 5000);
  const [shown, setShown] = useState<number[]>([]);
  if (data?.status !== "ready") return null;
  const name = (k: ErrorKey) => t.errors[k].name;

  return (
    <section className="card stack" aria-label={t.forYou}>
      <p>
        <span className="chip chip-mark">{t.forYou}</span>
      </p>
      {data.skill && (
        <>
          <h2 className={styles.h2}>{t.noteTitle(name(data.skill))}</h2>
          <p>{t.noteBody(data.essays, data.window)}</p>
          <ul className={styles.fixes}>
            {data.fixes.map((f, i) => (
              <li key={i}>
                <div>
                  <q>{f.quote}</q>
                  <p className="hint">{shown.includes(i) ? <b className={styles.answer}>{f.fix}</b> : f.hint}</p>
                </div>
                {!shown.includes(i) && (
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShown((s) => [...s, i])}>
                    {t.showAnswer}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {data.good && (
        <p>
          <Icon name="check_circle" /> {t.goodNews(name(data.good))}
        </p>
      )}
    </section>
  );
}

/** Above the practice box: what to watch for while writing this one. */
export function PracticeFocus() {
  const t = useT().skills;
  const skills = useSkillProfile();
  const [hidden, setHidden] = useState(false);
  if (hidden || !skills?.focus) return null;
  return (
    <section className={styles.focus}>
      <div>
        <p>{t.focus}</p>
        <h2 className={styles.focusTitle}>{t.errors[skills.focus].name}</h2>
        <p>{t.errors[skills.focus].check}</p>
      </div>
      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setHidden(true)}>
        {t.hide}
      </button>
    </section>
  );
}
