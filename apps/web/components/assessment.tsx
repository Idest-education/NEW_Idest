"use client";

import { useEffect, useState } from "react";
import { CRITERIA, criterionName, type Feedback, type GraderLabel, type Scores, type TaskType } from "../lib/api";
import { band, bandTone, bandWord } from "../lib/format";
import { useReducedMotion } from "../lib/motion";
import { useT } from "../lib/i18n";
import styles from "./assessment.module.css";

/**
 * The scored result, top to bottom: overall band and the one-paragraph verdict, one card per criterion
 * (band, comment, the evidence behind it). Sentence fixes live on the essay itself (EssayText).
 */
export function Assessment({
  scores,
  feedback,
  by,
  taskType,
  grader,
}: {
  scores: Scores;
  feedback: Feedback;
  by: "ai" | "teacher";
  taskType: TaskType;
  grader?: GraderLabel | null;
}) {
  const comment = feedback.comment ?? feedback.summary;
  const shown = useCountUp(scores.overall);
  // Colours follow the IELTS bands; a 0-10 grader's scores are mapped onto them.
  const toneOf = (n: number) => bandTone(grader ? (n * 9) / grader.scaleMax : n);
  const tone = toneOf(scores.overall);
  const t = useT().assessment;

  return (
    <div className={styles.wrap}>
      <div className={styles.top}>
        <div className={styles.overall}>
          <span className={`${styles.band} num tone-${tone}`} aria-hidden="true">
            {band(shown)}
            {tone === "great" && <span className={styles.sparkle}>✦</span>}
          </span>
          <span className="sr-only">{band(scores.overall)}</span>
          <span className={styles.overallLabel}>
            {grader ? t.overallOutOf(grader.scaleMax, grader.name) : `${t.overallBand} · ${bandWord(scores.overall)}`}
          </span>
        </div>
        <span className={`chip ${by === "teacher" ? "chip-ok" : "chip-accent"}`}>
          {by === "teacher" ? t.byTeacher : t.byAi}
        </span>
      </div>

      {comment && <p className={styles.summary}>{comment}</p>}

      <ul className={styles.criteria} aria-label={t.criteria}>
        {CRITERIA.map((c, i) => {
          const { name, short } = criterionName(c, taskType, grader);
          const note = feedback.criteria?.[c.key];
          const tone = toneOf(scores[c.key]);
          return (
            <li key={c.key} className={styles.criterion} style={{ animationDelay: `${0.15 + i * 0.08}s` }}>
              <div className={styles.criterionHead}>
                <span className={`${styles.criterionBand} num tone-${tone} tile-${tone}`}>{band(scores[c.key])}</span>
                <span className={styles.criterionTitle}>
                  <abbr title={name} className={styles.criterionShort}>
                    {short}
                  </abbr>
                  <span className={styles.criterionName}>{name}</span>
                </span>
              </div>
              {note?.comment && <p className={styles.criterionComment}>{note.comment}</p>}
              {(note?.reasoning || !!note?.evidence?.length) && (
                <details className={styles.why}>
                  <summary>{grader ? t.whyScore : t.whyBand}</summary>
                  {note.evidence?.map((q, j) => (
                    <blockquote key={j} className={styles.quote}>
                      {q}
                    </blockquote>
                  ))}
                  {note.reasoning && <p className="hint">{note.reasoning}</p>}
                </details>
              )}
            </li>
          );
        })}
      </ul>

      {(!!feedback.strengths?.length || !!feedback.improvements?.length) && (
        <div className={styles.lists}>
          {!!feedback.strengths?.length && (
            <section>
              <h3 className={styles.h3}>{t.whatWorks}</h3>
              <ul className={styles.bullets}>
                {feedback.strengths.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            </section>
          )}
          {!!feedback.improvements?.length && (
            <section>
              <h3 className={styles.h3}>{t.nextBand}</h3>
              <ul className={styles.bullets}>
                {feedback.improvements.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

    </div>
  );
}

/** Counts the band up from 0 once, easing out, so the score lands like a reveal. */
function useCountUp(target: number) {
  const reduce = useReducedMotion();
  const [value, setValue] = useState<number | null>(null);
  useEffect(() => {
    if (reduce) return;
    let frame = 0;
    const start = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - start) / 900);
      setValue(k < 1 ? Math.round((1 - (1 - k) ** 3) * target * 2) / 2 : target);
      if (k < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target, reduce]);
  return reduce || value === null ? target : value;
}
