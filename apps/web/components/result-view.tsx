"use client";

import Link from "next/link";
import { useState } from "react";
import { ApiError, describeError } from "../lib/api";
import { isWorking, shortDate, taskLabel } from "../lib/format";
import { EssayText } from "./essay-text";
import { useT } from "../lib/i18n";
import type { Messages } from "../lib/messages/en";
import { useApi, useLoad } from "../lib/use-api";
import { Assessment } from "./assessment";
import { Chat } from "./chat";
import { Icon } from "./icon";
import { Mascot, type MascotMood } from "./mascot";
import { useToast } from "./toast";
import Image from "next/image";
import gradingFailed from "../public/illustrations/grading-failed.webp";
import { isTeacher, Notice, useAccount } from "./session";
import { EssayNote } from "./skill-profile";
import styles from "./result-view.module.css";

export function ResultView({ id }: { id: string }) {
  const api = useApi();
  const { profile } = useAccount();
  const m = useT();
  const t = m.result;
  const [notFound, setNotFound] = useState(false);
  const { data, error, reload } = useLoad(
    `result:${id}`,
    () =>
      api.result(id).catch((err) => {
        if (err instanceof ApiError && (err.status === 404 || err.status === 400)) setNotFound(true);
        throw err;
      }),
    (d) => isWorking(d.status) || (d.status === "published" && !d.result),
    2500,
  );
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);
  const toast = useToast();
  const [expanded, setExpanded] = useState(false);

  if (notFound) {
    return (
      <Notice mood="lost" title={t.notFoundTitle} body={t.notFoundBody}>
        <Link className="btn btn-primary" href="/">
          {m.common.gradeAnEssay}
        </Link>
      </Notice>
    );
  }
  if (error && !data) {
    return (
      <Notice mood="oops" title={t.loadError} body={error}>
        <button className="btn btn-secondary" onClick={reload}>
          {m.common.tryAgain}
        </button>
      </Notice>
    );
  }
  if (!data) {
    return (
      <div className={styles.thread} aria-busy="true">
        <div className={`skeleton ${styles.userSkeleton}`} />
        <div className="skeleton" style={{ height: 160 }} />
      </div>
    );
  }

  const retry = async () => {
    setRetrying(true);
    setRetryError(null);
    try {
      await api.retryGrading(id);
      reload();
    } catch (err) {
      setRetryError(describeError(err));
    } finally {
      setRetrying(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast(t.linkCopied);
    } catch {
      toast(t.copyFallback, "info");
    }
  };

  const long = data.essayText.length > 900;
  const fixes = data.result?.feedback.sentence_feedback ?? [];

  return (
    <div className={styles.thread}>
      <article className={styles.user} aria-label={t.essayAria}>
        <p className={styles.meta}>
          {t.you} · {taskLabel(data.taskType)} · <span className="num">{m.common.words(data.wordCount)}</span> · {shortDate(data.submittedAt)}
        </p>
        <p className={styles.prompt}>{data.taskPrompt}</p>
        {data.taskImageUrl && (
          // eslint-disable-next-line @next/next/no-img-element -- remote chart from the API host
          <img src={data.taskImageUrl} alt={m.common.chartAlt} className={styles.chart} />
        )}
        <div className={styles.essay} data-clamped={long && !expanded ? "" : undefined}>
          <EssayText text={data.essayText} comments={fixes} taskType={data.taskType} grader={data.grader} />
        </div>
        {fixes.length > 0 && (
          <p className="hint">{t.hoverHint}</p>
        )}
        {long && (
          <button className="btn btn-ghost btn-sm" onClick={() => setExpanded((e) => !e)} aria-expanded={expanded}>
            {expanded ? t.showLess : t.showFull}
          </button>
        )}
      </article>

      <article className={styles.reply} aria-label={t.assessment}>
        <div className={styles.avatar}>
          <Mascot mood={replyMood(data)} size={48} />
        </div>
        <div className={styles.replyBody}>
          <div aria-live="polite" role="status" className={styles.live}>
            {isWorking(data.status) && <Working status={data.status} t={t} />}
          </div>

          {data.status === "submitted" && !data.result && (
            <Problem
              title={t.notSentTitle}
              body={t.notSentBody}
              onRetry={retry}
              retrying={retrying}
            />
          )}
          {data.status === "failed" && (
            <Problem
              title={t.failedTitle}
              body={t.failedBody}
              onRetry={retry}
              retrying={retrying}
            />
          )}
          {retryError && (
            <p className="alert alert-danger" role="alert">
              <Icon name="error" /> {retryError}
            </p>
          )}

          {data.result && !data.grader && profile?.role === "learner" && <EssayNote id={id} />}

          {data.result && <Assessment scores={data.result.scores} feedback={data.result.feedback} by={data.result.by} taskType={data.taskType} grader={data.grader} />}

          <div className={styles.actions}>
            <button className="btn btn-secondary btn-sm" onClick={copy}>
              <Icon name="content_copy" /> {t.copyLink}
            </button>
            <Link className="btn btn-secondary btn-sm" href="/">
              <Icon name="edit_square" /> {t.gradeAnother}
            </Link>
            {isTeacher(profile) && data.result && (
              <Link className="btn btn-ghost btn-sm" href={`/review/${id}`}>
                {t.reviewEdit}
              </Link>
            )}
          </div>

          {data.result && <Chat id={id} custom={data.grader !== null} />}
        </div>
      </article>
    </div>
  );
}

function replyMood(d: { status: string; result: { scores: { overall: number } } | null }): MascotMood {
  if (d.result) return d.result.scores.overall >= 7 ? "celebrate" : "idle";
  if (d.status === "failed" || d.status === "submitted") return "oops";
  return "scoring";
}

function Working({ status, t }: { status: "queued" | "scoring" | string; t: Messages["result"] }) {
  return (
    <div className={styles.working}>
      <div>
        <p className={styles.workingTitle}>
          {status === "queued" ? t.queued : t.scoring}
        </p>
        <p className="hint">{t.workingHint}</p>
      </div>
    </div>
  );
}

function Problem({
  title,
  body,
  onRetry,
  retrying,
}: {
  title: string;
  body: string;
  onRetry: () => void;
  retrying: boolean;
}) {
  const m = useT();
  return (
    <div className={styles.problem} role="alert">
      <Image src={gradingFailed} alt="" sizes="240px" style={{ width: 240, height: "auto", maxWidth: "100%" }} />
      <p className={styles.workingTitle}>{title}</p>
      <p className="muted">{body}</p>
      <button className="btn btn-primary btn-sm" onClick={onRetry} disabled={retrying}>
        <Icon name="refresh" /> {retrying ? m.common.sending : m.common.tryAgain}
      </button>
    </div>
  );
}
