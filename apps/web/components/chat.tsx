"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { describeError } from "../lib/api";
import { useApi, useLoad } from "../lib/use-api";
import { useT } from "../lib/i18n";
import { Icon } from "./icon";
import { Mascot } from "./mascot";
import { useAccount } from "./session";
import styles from "./chat.module.css";

const MAX_CHARS = 1000;

/** Follow-up questions about a graded essay. Hidden from anyone but the essay's owner. */
/** `custom`: scored by a teacher's own grader, so IELTS criterion names would mislead. */
export function Chat({ id, custom }: { id: string; custom?: boolean }) {
  const api = useApi();
  const { signedIn } = useAccount();
  const m = useT();
  const t = m.chat;
  const { data, error, reload } = useLoad(
    `chat:${id}:${signedIn}`,
    () => api.chat(id),
    (d) => d.turns.some((t) => t.status === "pending"),
    2500,
  );
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  // Not the owner, or the thread failed to load: the result still stands on its own.
  if (!data) return error ? null : <div className="skeleton" style={{ height: 120 }} aria-busy="true" />;

  const waiting = data.turns.some((t) => t.status === "pending");
  const out = data.remaining === 0;

  const send = async (e: FormEvent) => {
    e.preventDefault();
    const q = question.trim();
    if (!q) return;
    setBusy(true);
    setSendError(null);
    try {
      await api.ask(id, q);
      setQuestion("");
    } catch (err) {
      setSendError(describeError(err));
    } finally {
      setBusy(false);
      reload();
    }
  };

  return (
    <section className={styles.chat} aria-label={t.aria}>
      <div className={styles.head}>
        <h2 className={styles.title}>{t.title}</h2>
        <span className="hint num" role="status">
          {t.left(data.remaining, data.limit)}
        </span>
      </div>

      {data.turns.map((turn) => (
        <div key={turn.id} className={styles.turn}>
          <p className={styles.question}>{turn.question}</p>
          <div className={styles.answer}>
            <Mascot mood={turn.status === "failed" ? "oops" : turn.status === "pending" ? "reading" : "idle"} size={32} />
            {turn.status === "answered" && <p className={styles.answerText}>{turn.answer}</p>}
            {turn.status === "pending" && <p className="muted">{t.thinking}</p>}
            {turn.status === "failed" && (
              <p className="muted">{t.failed}</p>
            )}
          </div>
        </div>
      ))}

      {!out && (
        <form className={styles.form} onSubmit={send}>
          <label className="sr-only" htmlFor="chat-question">
            {t.label}
          </label>
          <textarea
            id="chat-question"
            className="textarea"
            rows={2}
            maxLength={MAX_CHARS}
            placeholder={custom ? t.placeholderCustom : t.placeholder}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
            disabled={waiting}
          />
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy || waiting || !question.trim()}>
            <Icon name="arrow_upward" /> {busy ? m.common.sending : t.ask}
          </button>
        </form>
      )}
      {sendError && (
        <p className="alert alert-danger" role="alert">
          <Icon name="error" /> {sendError}
        </p>
      )}

      {!signedIn && (
        <div className={`alert alert-mark ${styles.upsell}`}>
          <Icon name="info" />
          <span>
            {out ? t.upsellUsed : t.upsellFree}
            {t.upsellTail}
          </span>
          <Link className="btn btn-primary btn-sm" href="/sign-up">
            {m.common.signUp}
          </Link>
        </div>
      )}
    </section>
  );
}
