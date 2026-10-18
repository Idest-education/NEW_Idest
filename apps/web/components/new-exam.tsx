"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { describeError, type Question, type TaskType } from "../lib/api";
import { taskLabel } from "../lib/format";
import { useT } from "../lib/i18n";
import { useApi, useLoad } from "../lib/use-api";
import { ChartPicker } from "./composer-parts";
import { GraderPicker } from "./grader-picker";
import { Icon } from "./icon";
import styles from "./new-exam.module.css";

type Which = "task_1" | "task_2" | "both";
/** IELTS timing: 20 minutes for Task 1, 40 for Task 2, 60 for the full paper. */
const IELTS_MINUTES: Record<Which, number> = { task_1: 20, task_2: 40, both: 60 };
type Source = { kind: "bank"; question: Question | null } | { kind: "own"; prompt: string; chart: File | null };

export function NewExam() {
  const api = useApi();
  const router = useRouter();
  const t = useT().exams;
  const [title, setTitle] = useState("");
  const [which, setWhich] = useState<Which>("task_2");
  const [minutes, setMinutes] = useState<number | null>(null);
  const [autoSubmit, setAutoSubmit] = useState(true);
  const [limit, setLimit] = useState(3);
  const [graderId, setGraderId] = useState("");
  const [sources, setSources] = useState<Record<TaskType, Source>>({
    task_1: { kind: "bank", question: null },
    task_2: { kind: "bank", question: null },
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const tasks: TaskType[] = which === "both" ? ["task_1", "task_2"] : [which];
  const duration = minutes ?? IELTS_MINUTES[which];
  const set = (k: TaskType, s: Source) => setSources((all) => ({ ...all, [k]: s }));

  async function create(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!title.trim()) return setError(t.needTitle);
    const fields: Record<string, string | File | undefined> = {};
    for (const k of tasks) {
      const s = sources[k];
      const n = k === "task_1" ? "task1" : "task2";
      if (s.kind === "bank") {
        if (!s.question) return setError(t.needQuestion(taskLabel(k)));
        fields[`${n}QuestionId`] = s.question.id;
      } else {
        if (!s.prompt.trim()) return setError(t.needQuestion(taskLabel(k)));
        fields[`${n}Prompt`] = s.prompt.trim();
        if (k === "task_1" && s.chart) fields.task1Image = s.chart;
      }
    }
    setBusy(true);
    try {
      const exam = await api.createExam({
        title: title.trim(),
        durationMinutes: duration,
        violationLimit: autoSubmit ? limit : undefined,
        graderId: graderId || undefined,
        ...fields,
      });
      router.push(`/exams/${exam.id}`);
    } catch (err) {
      setError(describeError(err));
      setBusy(false);
    }
  }

  return (
    <div className="page page-narrow">
      <h1 className="page-title">{t.newTitle}</h1>
      <form className="card stack" onSubmit={create}>
        <div className="field">
          <label className="label" htmlFor="exam-title">
            {t.title}
          </label>
          <input id="exam-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} placeholder={t.titlePlaceholder} />
        </div>

        <fieldset className="field">
          <legend className="label">{t.which}</legend>
          <div className="row">
            {(["task_1", "task_2", "both"] as const).map((k) => (
              <label key={k} className={`btn btn-sm ${which === k ? "btn-primary" : "btn-secondary"}`}>
                <input type="radio" name="which" className="sr-only" checked={which === k} onChange={() => setWhich(k)} />
                {k === "both" ? t.both : taskLabel(k)}
              </label>
            ))}
          </div>
        </fieldset>

        {tasks.map((k) => (
          <TaskSource key={k} taskType={k} value={sources[k]} onChange={(s) => set(k, s)} />
        ))}

        <div className="row">
          <div className="field">
            <label className="label" htmlFor="exam-minutes">
              {t.minutes}
            </label>
            <input
              id="exam-minutes"
              className="input num"
              type="number"
              min={1}
              max={300}
              value={duration}
              onChange={(e) => setMinutes(Number(e.target.value) || null)}
              style={{ width: 120 }}
            />
            <p className="hint">{t.ieltsTime(IELTS_MINUTES[which])}</p>
          </div>
        </div>

        <div className="field">
          <label className="row">
            <input type="checkbox" checked={autoSubmit} onChange={(e) => setAutoSubmit(e.target.checked)} />
            {t.autoSubmit}
            <input
              aria-label={t.limit}
              className="input num"
              type="number"
              min={1}
              max={50}
              value={limit}
              disabled={!autoSubmit}
              onChange={(e) => setLimit(Math.max(1, Number(e.target.value) || 1))}
              style={{ width: 72 }}
            />
            {t.flagsWord}
          </label>
          <p className="hint">{autoSubmit ? t.autoSubmitHint : t.flagOnlyHint}</p>
        </div>

        {error && (
          <p className="alert alert-danger" role="alert">
            <Icon name="error" /> {error}
          </p>
        )}
        <div className="row" style={{ justifyContent: "flex-end" }}>
          <GraderPicker value={graderId} onChange={setGraderId} />
          <button className="btn btn-primary" disabled={busy}>
            <Icon name="link" /> {busy ? t.creating : t.create}
          </button>
        </div>
      </form>
    </div>
  );
}

function TaskSource({ taskType, value, onChange }: { taskType: TaskType; value: Source; onChange: (s: Source) => void }) {
  const t = useT().exams;
  return (
    <fieldset className={styles.task}>
      <legend className="label">{taskLabel(taskType)}</legend>
      <div className="row">
        <button type="button" className={`btn btn-sm ${value.kind === "bank" ? "btn-primary" : "btn-secondary"}`} onClick={() => onChange({ kind: "bank", question: null })}>
          {t.fromBank}
        </button>
        <button
          type="button"
          className={`btn btn-sm ${value.kind === "own" ? "btn-primary" : "btn-secondary"}`}
          onClick={() => onChange({ kind: "own", prompt: "", chart: null })}
        >
          {t.writeOwn}
        </button>
      </div>
      {value.kind === "bank" ? (
        <BankPick taskType={taskType} value={value.question} onChange={(question) => onChange({ kind: "bank", question })} />
      ) : (
        <>
          <label className="sr-only" htmlFor={`own-${taskType}`}>
            {t.ownPrompt}
          </label>
          <textarea
            id={`own-${taskType}`}
            className="textarea"
            rows={4}
            maxLength={4000}
            placeholder={t.ownPrompt}
            value={value.prompt}
            onChange={(e) => onChange({ ...value, prompt: e.target.value })}
          />
          {taskType === "task_1" && <ChartPicker file={value.chart} onChange={(chart) => onChange({ ...value, chart })} />}
        </>
      )}
    </fieldset>
  );
}

function BankPick({ taskType, value, onChange }: { taskType: TaskType; value: Question | null; onChange: (q: Question | null) => void }) {
  const api = useApi();
  const t = useT().exams;
  const [q, setQ] = useState("");
  const { data } = useLoad(value ? null : `bank:${taskType}:${q}`, () => api.questions({ page: 1, limit: 5, taskType, q }));

  if (value)
    return (
      <div className={styles.picked}>
        <p className={styles.pickedText}>{value.promptText}</p>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange(null)}>
          {t.change}
        </button>
      </div>
    );
  return (
    <div className="stack">
      <label className="sr-only" htmlFor={`bank-${taskType}`}>
        {t.searchBank}
      </label>
      <input id={`bank-${taskType}`} className="input" type="search" placeholder={t.searchBank} value={q} onChange={(e) => setQ(e.target.value)} />
      <ul className={styles.results}>
        {data?.data.map((question) => (
          <li key={question.id}>
            <button type="button" className={styles.result} onClick={() => onChange(question)}>
              <span className={styles.resultText}>{question.promptText}</span>
              {question.imageUrl && <Icon name="image" />}
            </button>
          </li>
        ))}
        {data && data.data.length === 0 && <li className="hint">{t.noResults}</li>}
      </ul>
    </div>
  );
}
