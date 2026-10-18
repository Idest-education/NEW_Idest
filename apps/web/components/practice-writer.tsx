"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ApiError, describeError } from "../lib/api";
import { countWords, taskLabel } from "../lib/format";
import { useT } from "../lib/i18n";
import { useApi, useLoad } from "../lib/use-api";
import { Icon } from "./icon";
import { noPaste } from "./no-paste";
import { useAccount, Notice } from "./session";
import { useToast } from "./toast";
import { captchaMessage, useTurnstile } from "./turnstile";
import styles from "./composer.module.css";

// Same limits as the composer: the server treats 20 words or fewer as abuse.
const MIN_WORDS = 21;
const MAX_WORDS = 1500;
/** IELTS timing per task, in minutes. */
const MINUTES = { task_1: 20, task_2: 40 } as const;

const clock = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** Writes an answer to one bank question: no pasting, optional exam timer that starts with the first keystroke. */
export function PracticeWriter({ id }: { id: string }) {
  const api = useApi();
  const router = useRouter();
  const m = useT();
  const t = m.practice;
  const c = m.composer;
  const toast = useToast();
  const { loaded, signedIn, bumpRecents } = useAccount();
  const check = useTurnstile(loaded && !signedIn, "grade");
  const question = useLoad(`question:${id}`, () => api.question(id));

  const [essay, setEssay] = useState("");
  const [timerOn, setTimerOn] = useState(true);
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const key = useRef<string | null>(null);

  useEffect(() => {
    if (!endsAt || !timerOn) return;
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, [endsAt, timerOn]);

  if (question.error && !question.data) {
    return (
      <Notice io="lost" title={t.notFound} body={question.error}>
        <Link className="btn btn-primary" href="/practice">
          {t.back}
        </Link>
      </Notice>
    );
  }
  if (!question.data) return <div className="page skeleton" style={{ height: 320 }} />;
  const q = question.data;
  const total = MINUTES[q.taskType] * 60_000;
  const left = endsAt ? endsAt - now : total;
  const words = countWords(essay);

  const write = (text: string) => {
    if (!endsAt) {
      const start = Date.now();
      setEndsAt(start + total);
      setNow(start);
    }
    setEssay(text);
  };

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (words < MIN_WORDS) return setError(c.notEssay);
    if (words > MAX_WORDS) return setError(c.tooLong(MAX_WORDS));
    key.current ??= crypto.randomUUID();
    setBusy(true);
    try {
      const { id: gradingId } = await api.grade(
        { taskType: q.taskType, taskPrompt: q.promptText, essayText: essay, questionId: q.id, idempotencyKey: key.current },
        await check.token(),
      );
      bumpRecents();
      router.push(`/r/${gradingId}`);
    } catch (err) {
      setError(err instanceof ApiError && err.code === "captcha_failed" ? captchaMessage(check.fail()) : describeError(err));
      setBusy(false);
    }
  }

  return (
    <div className="page page-narrow">
      <Link href="/practice" className="btn btn-ghost btn-sm" style={{ justifySelf: "start" }}>
        <Icon name="arrow_back" /> {t.back}
      </Link>

      <form className={styles.card} onSubmit={submit} noValidate>
        <div className={styles.head} style={{ justifyContent: "space-between" }}>
          <span className="chip chip-accent">
            {taskLabel(q.taskType)} · {MINUTES[q.taskType]} min
          </span>
          <span className="row">
            {timerOn && (
              <span className={`num ${left <= 0 ? "tone-low" : ""}`} role="timer" style={{ fontWeight: 700 }}>
                <Icon name="timer" /> {clock(left)}
              </span>
            )}
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setTimerOn((on) => !on)}>
              {timerOn ? t.timerOff : t.timerOn}
            </button>
          </span>
        </div>

        <p style={{ padding: "4px 8px", whiteSpace: "pre-line" }}>{q.promptText}</p>
        {q.imageUrl && (
          // eslint-disable-next-line @next/next/no-img-element -- Cloudinary chart of any size
          <img src={q.imageUrl} alt={m.common.chartAlt} style={{ maxHeight: 360, objectFit: "contain", margin: "0 auto" }} />
        )}

        <label className="sr-only" htmlFor="essay">
          {t.essayLabel}
        </label>
        <textarea
          id="essay"
          className={`${styles.bare} ${styles.essay}`}
          placeholder={t.essayPlaceholder}
          value={essay}
          onChange={(e) => write(e.target.value)}
          {...noPaste(() => toast(t.noPaste))}
          spellCheck={false}
          autoCorrect="off"
          autoComplete="off"
          rows={14}
        />

        {timerOn && endsAt && left <= 0 && (
          <p className="alert alert-mark" role="status" style={{ margin: 4 }}>
            <Icon name="hourglass_top" /> <span>{t.timeUp}</span>
          </p>
        )}

        <div className={styles.foot}>
          <span className={styles.spacer} />
          <span className={`${styles.count} num ${essay && (words < MIN_WORDS || words > MAX_WORDS) ? styles.countBad : ""}`}>
            {c.wordCount(words, MAX_WORDS)}
          </span>
          <button type="submit" className={`btn btn-primary ${styles.send}`} disabled={busy}>
            {busy ? <Icon name="progress_activity" className={styles.spin} /> : <Icon name="arrow_upward" />}
            {busy ? m.common.sending : c.grade}
          </button>
        </div>

        {error && (
          <p className="alert alert-danger" role="alert" style={{ margin: 4 }}>
            <Icon name="error" /> <span>{error}</span>
          </p>
        )}
        {check.widget}
      </form>
    </div>
  );
}
