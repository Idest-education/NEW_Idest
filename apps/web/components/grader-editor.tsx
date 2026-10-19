"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { CRITERIA, describeError, type Grader, type GraderCriterion, type GraderDraft } from "../lib/api";
import { useT } from "../lib/i18n";
import { useApi, useLoad } from "../lib/use-api";
import { Icon } from "./icon";
import { Mascot } from "./mascot";
import styles from "./grader-editor.module.css";

const LEVELS = ["IELTS Academic", "Upper-intermediate (B2)", "Intermediate (B1)", "Elementary (A2)", "Beginner (A1)", "Primary school"];

/**
 * Describe → (at most one round of questions) → review and save. Polls the draft while the AI works.
 * With `grader`, the result is saved as that grader's next version.
 */
export function GraderEditor({ grader }: { grader?: Grader }) {
  const api = useApi();
  const router = useRouter();
  const t = useT().graders;
  const [name, setName] = useState(grader?.name ?? "");
  const [level, setLevel] = useState(grader?.latest.level ?? "");
  const [scaleMax, setScaleMax] = useState(grader?.latest.scaleMax ?? 9);
  const [brief, setBrief] = useState(grader?.latest.brief ?? "");
  const [draftId, setDraftId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const draft = useLoad(draftId ? `grader-draft:${draftId}` : null, () => api.graderDraft(draftId!), (d) => d.status === "pending", 2000);
  const d = draft.data?.id === draftId ? draft.data : undefined;

  async function run(action: () => Promise<GraderDraft>) {
    setError(null);
    setBusy(true);
    try {
      const next = await action();
      setDraftId(next.id);
      // Answering keeps the same draft id, so the key does not change: fetch again to resume polling.
      if (next.id === draftId) draft.reload();
    } catch (err) {
      setError(describeError(err));
    }
    setBusy(false);
  }

  const build = (e?: FormEvent) => {
    e?.preventDefault();
    if (!name.trim() || !level.trim() || !brief.trim()) return setError(t.fillAll);
    void run(() => api.createGraderDraft({ name, level, scaleMax, brief, graderId: grader?.id }));
  };

  const working = busy || d?.status === "pending" || (draftId !== null && !d);

  return (
    <div className="page page-narrow">
      <Link href="/graders" className="btn btn-ghost btn-sm" style={{ justifySelf: "start" }}>
        <Icon name="arrow_back" /> {t.title}
      </Link>
      <h1 className="page-title">{grader ? t.editTitle(grader.name) : t.newTitle}</h1>

      <form className="card stack" onSubmit={build}>
        <h2 className={styles.step}>{t.step1}</h2>
        <div className="field">
          <label className="label" htmlFor="grader-name">
            {t.name}
          </label>
          <input id="grader-name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder={t.namePlaceholder} />
        </div>
        <div className="field">
          <label className="label" htmlFor="grader-level">
            {t.level}
          </label>
          <input id="grader-level" className="input" list="grader-levels" value={level} onChange={(e) => setLevel(e.target.value)} maxLength={80} />
          <datalist id="grader-levels">
            {LEVELS.map((l) => (
              <option key={l} value={l} />
            ))}
          </datalist>
        </div>
        <fieldset className="field">
          <legend className="label">{t.scale}</legend>
          <div className="row">
            {[9, 10].map((n) => (
              <label key={n} className={`btn btn-sm ${scaleMax === n ? "btn-primary" : "btn-secondary"}`}>
                <input type="radio" name="scale" className="sr-only" checked={scaleMax === n} onChange={() => setScaleMax(n)} />
                {t.scaleOption(n)}
              </label>
            ))}
          </div>
          <p className="hint">{t.scaleHint}</p>
        </fieldset>
        <div className="field">
          <label className="label" htmlFor="grader-brief">
            {t.brief}
          </label>
          <textarea id="grader-brief" className="textarea" rows={6} value={brief} onChange={(e) => setBrief(e.target.value)} maxLength={4000} placeholder={t.briefPlaceholder} />
        </div>
        {!grader && (
          <div className="stack" style={{ gap: 6 }}>
            <p className="hint">{t.examplesTitle}</p>
            <div className="row">
              {t.examples.map((ex) => (
                <button
                  key={ex.label}
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    setName(ex.name);
                    setLevel(ex.level);
                    setScaleMax(ex.scaleMax);
                    setBrief(ex.brief);
                  }}
                >
                  <Icon name="lightbulb" /> {ex.label}
                </button>
              ))}
            </div>
          </div>
        )}
        <button className="btn btn-primary" disabled={working} style={{ justifySelf: "start" }}>
          <Icon name="auto_awesome" /> {d ? t.rebuild : t.build}
        </button>
      </form>

      {error && (
        <p className="alert alert-danger" role="alert">
          <Icon name="error" /> {error}
        </p>
      )}
      {working && (
        <div className="row" role="status">
          <Mascot mood="reading" size={56} />
          <span className="muted">{d?.round === 2 ? t.finishing : t.thinking}</span>
        </div>
      )}
      {d?.status === "failed" && (
        <p className="alert alert-danger" role="alert">
          <Icon name="error" /> {t.failed}
        </p>
      )}
      {d?.status === "questions" && <Questions draft={d} disabled={working} onAnswer={(answers) => run(() => api.answerGraderDraft(d.id, answers))} />}
      {d?.status === "ready" && d.result && (
        <Review
          key={d.id}
          scaleMax={d.scaleMax}
          initial={d.result}
          onSave={async (result) => {
            await api.saveGraderDraft(d.id, result);
            router.push("/graders");
          }}
        />
      )}
    </div>
  );
}

function Questions({ draft, disabled, onAnswer }: { draft: GraderDraft; disabled: boolean; onAnswer: (a: string[]) => void }) {
  const t = useT().graders;
  const questions = draft.questions ?? [];
  const [answers, setAnswers] = useState(() => questions.map(() => ""));
  const ready = answers.every((a) => a.trim());
  return (
    <form
      className="card stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) onAnswer(answers);
      }}
    >
      <h2 className={styles.step}>{t.step2}</h2>
      <p className="hint">{t.questionsIntro}</p>
      {questions.map((q, i) => (
        <div key={i} className={`field ${styles.question}`}>
          <label className="label" htmlFor={`answer-${i}`}>
            {q}
          </label>
          <textarea
            id={`answer-${i}`}
            className="textarea"
            rows={2}
            maxLength={1000}
            value={answers[i]}
            onChange={(e) => setAnswers((a) => a.map((x, j) => (j === i ? e.target.value : x)))}
          />
        </div>
      ))}
      <button className="btn btn-primary" disabled={disabled || !ready} style={{ justifySelf: "start" }}>
        {t.finish}
      </button>
    </form>
  );
}

function Review({
  scaleMax,
  initial,
  onSave,
}: {
  scaleMax: number;
  initial: { systemPrompt: string; criteria: GraderCriterion[] };
  onSave: (r: { systemPrompt: string; criteria: GraderCriterion[] }) => Promise<void>;
}) {
  const t = useT().graders;
  const [prompt, setPrompt] = useState(initial.systemPrompt);
  const [criteria, setCriteria] = useState(initial.criteria);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const edit = (key: string, patch: Partial<GraderCriterion>) =>
    setCriteria((cs) => cs.map((c) => (c.key === key ? { ...c, ...patch } : c)));

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!prompt.trim() || criteria.some((c) => !c.name.trim() || !c.description.trim())) return setError(t.fillAll);
    setSaving(true);
    try {
      await onSave({ systemPrompt: prompt, criteria });
    } catch (err) {
      setError(describeError(err));
      setSaving(false);
    }
  }

  return (
    <form className="card stack" onSubmit={save}>
      <h2 className={styles.step}>{t.step3}</h2>
      <p className="hint">{t.reviewIntro(scaleMax)}</p>
      <div className={styles.criteria}>
        {criteria.map((c) => (
          <div key={c.key} className={styles.criterion}>
            <span className="hint">{t.replaces(CRITERIA.find((x) => x.key === c.key)!.name)}</span>
            <label className="sr-only" htmlFor={`crit-name-${c.key}`}>
              {t.criterionName}
            </label>
            <input id={`crit-name-${c.key}`} className="input" value={c.name} maxLength={60} onChange={(e) => edit(c.key, { name: e.target.value })} />
            <label className="sr-only" htmlFor={`crit-desc-${c.key}`}>
              {t.criterionDescription}
            </label>
            <textarea
              id={`crit-desc-${c.key}`}
              className="textarea"
              rows={5}
              maxLength={600}
              value={c.description}
              onChange={(e) => edit(c.key, { description: e.target.value })}
            />
          </div>
        ))}
      </div>
      <div className="field">
        <label className="label" htmlFor="grader-prompt">
          {t.prompt}
        </label>
        <textarea id="grader-prompt" className={`textarea ${styles.prompt}`} rows={12} maxLength={8000} value={prompt} onChange={(e) => setPrompt(e.target.value)} />
      </div>
      {error && (
        <p className="alert alert-danger" role="alert">
          <Icon name="error" /> {error}
        </p>
      )}
      <button className="btn btn-primary" disabled={saving} style={{ justifySelf: "start" }}>
        {saving ? t.saving : t.save}
      </button>
    </form>
  );
}
