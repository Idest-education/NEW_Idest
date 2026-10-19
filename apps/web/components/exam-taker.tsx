"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  ApiError,
  API_URL,
  describeError,
  type ExamAnswers,
  type ExamAttempt,
  type ExamPreview,
  type TaskType,
  type ViolationType,
} from "../lib/api";
import { countWords, taskLabel } from "../lib/format";
import { useT } from "../lib/i18n";
import { useApi, useLoad } from "../lib/use-api";
import { Icon } from "./icon";
import { Mascot } from "./mascot";
import { Logo } from "./logo";
import { noPaste } from "./no-paste";
import { ReportButton } from "./report-button";
import { PageHelp } from "./page-help";
import { captchaMessage, useTurnstile } from "./turnstile";
import styles from "./exam-taker.module.css";

const AUTOSAVE_MS = 15_000;
/** Switching tabs fires both blur and visibilitychange; count them as one exit. */
const LEFT_DEBOUNCE_MS = 1500;
const MIN_WORDS = { task_1: 150, task_2: 250 } as const;

const storeKey = (token: string) => `exam-attempt:${token}`;
const read = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const write = (k: string, v: string | null) => {
  try {
    if (v === null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  } catch {
    // Private mode: a reload starts a new attempt, which the teacher sees as a second row.
  }
};
const clock = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** The whole exam for one link: intro and name, the strict writing screen, then "handed in". */
export function ExamTaker({ token }: { token: string }) {
  const api = useApi();
  const t = useT().exam;
  const preview = useLoad(`exam-preview:${token}`, () => api.examPreview(token));
  const [attempt, setAttempt] = useState<ExamAttempt | null>(null);
  // Storage is only readable in the browser, so every first render waits for this check.
  const [resuming, setResuming] = useState(true);

  // A reloaded page picks the attempt back up; the reload itself is flagged.
  useEffect(() => {
    const id = read(storeKey(token));
    if (!id) {
      setResuming(false);
      return;
    }
    let live = true;
    api
      .attempt(id)
      .then(async (a) => {
        if (!live) return;
        if (!a.submittedAt) await api.flagAttempt(id, [{ type: "reload", at: new Date().toISOString() }]).catch(() => null);
        setAttempt(a.submittedAt ? a : await api.attempt(id));
      })
      .catch(() => write(storeKey(token), null))
      .finally(() => live && setResuming(false));
    return () => {
      live = false;
    };
  }, [api, token]);

  if (resuming) return <Centered><Mascot mood="busy" size={80} /></Centered>;
  if (attempt?.submittedAt) return <Done attempt={attempt} onLeave={() => write(storeKey(token), null)} />;
  if (attempt) return <Writing attempt={attempt} onDone={setAttempt} />;
  if (preview.error && !preview.data)
    return (
      <Centered>
        <Mascot mood="lost" size={96} />
        <h1 className={styles.title}>{t.notFound}</h1>
      </Centered>
    );
  if (!preview.data) return <Centered><Mascot mood="busy" size={80} /></Centered>;
  return (
    <Intro
      token={token}
      preview={preview.data}
      onStart={(a) => {
        write(storeKey(token), a.id);
        setAttempt(a);
      }}
    />
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className={styles.centered}>{children}</div>;
}

function Intro({
  token,
  preview,
  onStart,
}: {
  token: string;
  preview: ExamPreview;
  onStart: (a: ExamAttempt) => void;
}) {
  const api = useApi();
  const t = useT().exam;
  const check = useTurnstile(true, "exam");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function start(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!name.trim()) return setError(t.needName);
    setBusy(true);
    // Full screen needs this click; asking later would be refused by the browser.
    await document.documentElement.requestFullscreen?.().catch(() => null);
    try {
      onStart(await api.startExam(token, name.trim(), await check.token()));
    } catch (err) {
      setError(err instanceof ApiError && err.code === "captcha_failed" ? captchaMessage(check.fail()) : describeError(err));
      setBusy(false);
      await document.exitFullscreen?.().catch(() => null);
    }
  }

  return (
    <div className={styles.intro}>
      <div className="row" style={{ justifyContent: "space-between", width: "100%", maxWidth: 560 }}>
        <Logo />
        <PageHelp topic="examTaker" />
      </div>
      <form className="card stack" onSubmit={start}>
        <p className="hint">{t.from(preview.teacher)}</p>
        <h1 className={styles.title}>{preview.title}</h1>
        <p className="row">
          {preview.tasks.map((k) => (
            <span key={k} className="chip chip-accent">
              {taskLabel(k)}
            </span>
          ))}
          <span className="chip">
            <Icon name="timer" /> {t.minutes(preview.durationMinutes)}
          </span>
        </p>
        {preview.closed ? (
          <p className="alert alert-danger" role="alert">
            <Icon name="lock" /> {t.closed}
          </p>
        ) : (
          <>
            <div className="alert alert-mark">
              <Icon name="flag" />
              <ul className={styles.rules}>
                <li>{t.ruleFullscreen}</li>
                <li>{t.ruleStay}</li>
                <li>{t.rulePaste}</li>
                <li>{preview.violationLimit ? t.ruleLimit(preview.violationLimit) : t.ruleFlagOnly}</li>
                <li>{t.ruleTime}</li>
              </ul>
            </div>
            <div className="field">
              <label className="label" htmlFor="taker-name">
                {t.name}
              </label>
              <input id="taker-name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} autoComplete="name" />
            </div>
            {error && (
              <p className="alert alert-danger" role="alert">
                <Icon name="error" /> {error}
              </p>
            )}
            <button className="btn btn-primary" disabled={busy}>
              {busy ? t.starting : t.start}
            </button>
            {check.widget}
          </>
        )}
      </form>
      <ReportButton entityType="exam" entityId={preview.id} />
    </div>
  );
}

function Writing({ attempt, onDone }: { attempt: ExamAttempt; onDone: (a: ExamAttempt) => void }) {
  const api = useApi();
  const t = useT().exam;
  const [answers, setAnswers] = useState<ExamAnswers>(attempt.draft);
  const [tab, setTab] = useState<TaskType>(attempt.tasks[0]!.taskType);
  const [flags, setFlags] = useState(attempt.violationCount);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fullscreen, setFullscreen] = useState(true);
  const [now, setNow] = useState(() => Date.now());
  // Server time minus device time, so a wrong device clock cannot add minutes.
  const [offset] = useState(() => new Date(attempt.serverNow).getTime() - Date.now());
  const saved = useRef(JSON.stringify(attempt.draft));
  const latest = useRef(answers);
  const finished = useRef(false);
  const lastLeft = useRef(0);
  const type = (text: string) =>
    setAnswers((a) => {
      latest.current = { ...a, [tab]: text };
      return latest.current;
    });

  const left = new Date(attempt.deadlineAt).getTime() - (now + offset);

  const finish = useCallback(
    async (reason: "taker" | "time") => {
      if (finished.current) return;
      finished.current = true;
      try {
        const done = await api.submitAttempt(attempt.id, latest.current);
        await document.exitFullscreen?.().catch(() => null);
        onDone(done);
      } catch (err) {
        finished.current = false;
        setError(reason === "time" ? t.submitRetry : describeError(err));
      }
    },
    [api, attempt.id, onDone, t.submitRetry],
  );

  const flag = useCallback(
    async (type: ViolationType) => {
      if (finished.current) return;
      try {
        const res = await api.flagAttempt(attempt.id, [{ type, at: new Date().toISOString() }]);
        setFlags(res.violationCount);
        if (res.submitted) {
          finished.current = true;
          await document.exitFullscreen?.().catch(() => null);
          onDone(await api.attempt(attempt.id));
          return;
        }
        setNotice(t.flagged(t.kinds[type], res.violationCount, attempt.violationLimit));
      } catch {
        // The flag is retried by the next event; never block writing on it.
      }
    },
    [api, attempt.id, attempt.violationLimit, onDone, t],
  );

  // Clock, and hand-in when time is up.
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, []);
  useEffect(() => {
    if (left <= 0) void finish("time");
  }, [left, finish]);

  // Autosave, and a last save when the page goes away.
  useEffect(() => {
    const save = () => {
      const body = JSON.stringify(latest.current);
      if (body === saved.current || finished.current) return;
      saved.current = body;
      void api.saveAttempt(attempt.id, latest.current).catch(() => (saved.current = ""));
    };
    const timer = setInterval(save, AUTOSAVE_MS);
    const onHide = () => {
      if (finished.current) return;
      // keepalive lets the request outlive the page.
      void fetch(`${API_URL}/exams/attempts/${attempt.id}/draft`, {
        method: "PUT",
        keepalive: true,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(latest.current),
      }).catch(() => null);
    };
    window.addEventListener("pagehide", onHide);
    return () => {
      clearInterval(timer);
      window.removeEventListener("pagehide", onHide);
    };
  }, [api, attempt.id]);

  // Leaving the page or full screen is flagged.
  useEffect(() => {
    const leftPage = () => {
      if (Date.now() - lastLeft.current < LEFT_DEBOUNCE_MS) return;
      lastLeft.current = Date.now();
      void flag("left_page");
    };
    const onVisibility = () => document.visibilityState === "hidden" && leftPage();
    const onFullscreen = () => {
      const on = document.fullscreenElement !== null;
      setFullscreen(on);
      if (!on) void flag("fullscreen_exit");
    };
    const noMenu = (e: Event) => e.preventDefault();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("blur", leftPage);
    document.addEventListener("fullscreenchange", onFullscreen);
    document.addEventListener("contextmenu", noMenu);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("blur", leftPage);
      document.removeEventListener("fullscreenchange", onFullscreen);
      document.removeEventListener("contextmenu", noMenu);
    };
  }, [flag]);

  // Phones without the full-screen API (iPhone Safari) still get every other check.
  const canFullscreen = typeof document !== "undefined" && document.fullscreenEnabled;
  const task = attempt.tasks.find((x) => x.taskType === tab)!;
  const words = countWords(answers[tab] ?? "");

  return (
    <div className={styles.exam}>
      <header className={styles.bar}>
        <span className={styles.barTitle}>
          <strong>{attempt.title}</strong> · {attempt.takerName}
        </span>
        <PageHelp topic="examTaker" />
        <span className={`chip ${flags ? "chip-danger" : ""}`} role="status">
          <Icon name="flag" /> {t.flags(flags, attempt.violationLimit)}
        </span>
        <span className={`${styles.timer} num ${left < 5 * 60_000 ? "tone-low" : ""}`} role="timer" aria-label={t.timeLeft}>
          {clock(left)}
        </span>
      </header>

      {canFullscreen && !fullscreen && (
        <div className={styles.cover}>
          <Icon name="lock" />
          <p>{t.backToFullscreen}</p>
          <button className="btn btn-primary" onClick={() => void document.documentElement.requestFullscreen().catch(() => null)}>
            {t.returnFullscreen}
          </button>
        </div>
      )}

      <main className={styles.body} hidden={canFullscreen && !fullscreen}>
        {attempt.tasks.length > 1 && (
          <div className="row" role="tablist" aria-label={t.tasks}>
            {attempt.tasks.map((x) => (
              <button
                key={x.taskType}
                role="tab"
                aria-selected={tab === x.taskType}
                className={`btn btn-sm ${tab === x.taskType ? "btn-primary" : "btn-secondary"}`}
                onClick={() => setTab(x.taskType)}
              >
                {taskLabel(x.taskType)} · <span className="num">{countWords(answers[x.taskType] ?? "")}</span>
              </button>
            ))}
          </div>
        )}
        <div className={styles.split}>
          <section className={`card ${styles.question}`} aria-label={t.question}>
            <p className="hint">{t.minimum(taskLabel(tab), MIN_WORDS[tab])}</p>
            <p className={styles.prompt}>{task.prompt}</p>
            {task.imageUrl && (
              // eslint-disable-next-line @next/next/no-img-element -- remote chart from the API host
              <img src={task.imageUrl} alt={t.chart} className={styles.chart} draggable={false} />
            )}
          </section>
          <section className={styles.answer}>
            <label className="sr-only" htmlFor="exam-answer">
              {t.answer}
            </label>
            <textarea
              id="exam-answer"
              key={tab}
              className={`textarea ${styles.textarea}`}
              value={answers[tab] ?? ""}
              onChange={(e) => type(e.target.value)}
              {...noPaste((kind) => void flag(kind))}
              onCopy={(e) => {
                e.preventDefault();
                void flag("copy");
              }}
              onCut={(e) => {
                e.preventDefault();
                void flag("copy");
              }}
              spellCheck={false}
              autoCorrect="off"
              autoCapitalize="off"
              autoComplete="off"
              placeholder={t.placeholder}
            />
            <div className="row" style={{ justifyContent: "space-between" }}>
              <span className={`hint num ${words < MIN_WORDS[tab] ? "" : "tone-good"}`}>{t.words(words)}</span>
              {confirming ? (
                <span className="row">
                  <span className="hint">{t.confirm}</span>
                  <button className="btn btn-primary btn-sm" onClick={() => void finish("taker")}>
                    {t.handIn}
                  </button>
                  <button className="btn btn-ghost btn-sm" onClick={() => setConfirming(false)}>
                    {t.keepWriting}
                  </button>
                </span>
              ) : (
                <button className="btn btn-primary" onClick={() => setConfirming(true)}>
                  {t.submit}
                </button>
              )}
            </div>
            {notice && (
              <p className="alert alert-danger" role="alert">
                <Icon name="flag" /> {notice}
              </p>
            )}
            {error && (
              <p className="alert alert-danger" role="alert">
                <Icon name="error" /> {error}
              </p>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}

function Done({ attempt, onLeave }: { attempt: ExamAttempt; onLeave: () => void }) {
  const t = useT().exam;
  // Handed in: the next person on this device starts fresh.
  useEffect(() => onLeave(), [onLeave]);
  return (
    <Centered>
      <Mascot mood="celebrate" size={96} />
      <h1 className={styles.title}>{t.doneTitle}</h1>
      <p className="muted">
        {attempt.submitReason === "violations" ? t.doneViolations : attempt.submitReason === "time" ? t.doneTime : t.doneBody}
      </p>
    </Centered>
  );
}
