"use client";

import { useState, type FormEvent } from "react";
import { describeError, type AdminQuestion, type TaskType } from "../lib/api";
import { shortDate, taskLabel } from "../lib/format";
import { useApi, useLoad } from "../lib/use-api";
import { useT } from "../lib/i18n";
import { ChartPicker, TaskToggle } from "./composer-parts";
import { useToast } from "./toast";
import { Icon } from "./icon";
import { PAGE_SIZE, Pager } from "./pager";
import styles from "./admin-view.module.css";

type Shown = "all" | "visible" | "hidden";

export function AdminQuestions() {
  const api = useApi();
  const toast = useToast();
  const m = useT();
  const t = m.adminPortal.questions;
  const [draft, setDraft] = useState("");
  const [filter, setFilter] = useState<{ q: string; taskType: TaskType | ""; shown: Shown; page: number }>({
    q: "",
    taskType: "",
    shown: "all",
    page: 1,
  });
  const list = useLoad(`admin-questions:${JSON.stringify(filter)}`, () =>
    api.admin.questions({ ...filter, taskType: filter.taskType || undefined, limit: PAGE_SIZE }),
  );
  const [mergeFrom, setMergeFrom] = useState<AdminQuestion | null>(null);
  const [error, setError] = useState<string | null>(null);

  const act = async (action: () => Promise<unknown>, done: string) => {
    setError(null);
    try {
      await action();
      toast(done);
      list.reload();
    } catch (err) {
      setError(describeError(err));
    }
  };

  const merge = (into: AdminQuestion) => {
    const from = mergeFrom!;
    setMergeFrom(null);
    setError(null);
    api.admin
      .mergeQuestion(from.id, into.id)
      .then((r) => {
        toast(t.merged(r.essaysMoved));
        list.reload();
      })
      .catch((err) => setError(describeError(err)));
  };

  return (
    <div className="page">
      <h1 className="page-title">{t.title}</h1>
      <AddQuestion onAdded={list.reload} />

      <form
        className={styles.filters}
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          setFilter((f) => ({ ...f, q: draft.trim(), page: 1 }));
        }}
      >
        <div className="field">
          <label className="label" htmlFor="q-search">
            {m.adminPortal.search}
          </label>
          <input id="q-search" className="input" value={draft} onChange={(e) => setDraft(e.target.value)} />
        </div>
        <div className="field">
          <label className="label" htmlFor="q-task">
            Task
          </label>
          <select
            id="q-task"
            className="select"
            value={filter.taskType}
            onChange={(e) => setFilter((f) => ({ ...f, taskType: e.target.value as TaskType | "", page: 1 }))}
          >
            <option value="">{t.anyTask}</option>
            <option value="task_1">Task 1</option>
            <option value="task_2">Task 2</option>
          </select>
        </div>
        <div className="field">
          <label className="label" htmlFor="q-shown">
            {m.adminPortal.users.status}
          </label>
          <select
            id="q-shown"
            className="select"
            value={filter.shown}
            onChange={(e) => setFilter((f) => ({ ...f, shown: e.target.value as Shown, page: 1 }))}
          >
            {(["all", "visible", "hidden"] as const).map((s) => (
              <option key={s} value={s}>
                {t.shown[s]}
              </option>
            ))}
          </select>
        </div>
        <button className="btn btn-secondary" style={{ flex: "0 0 auto" }}>
          <Icon name="search" /> {m.adminPortal.search}
        </button>
      </form>

      {mergeFrom && (
        <div className="alert row" role="status">
          <span style={{ flex: 1 }}>{t.mergeHint(mergeFrom.promptText.slice(0, 80))}</span>
          <button className="btn btn-ghost btn-sm" onClick={() => setMergeFrom(null)}>
            {m.common.cancel}
          </button>
        </div>
      )}
      {(error ?? list.error) && (
        <p className="alert alert-danger" role="alert">
          <Icon name="error" /> {error ?? list.error}
        </p>
      )}
      {list.loading && <div className="skeleton" style={{ height: 240 }} />}
      {list.data?.data.length === 0 && <p className="muted">{t.empty}</p>}
      {list.data && list.data.data.length > 0 && (
        <div className={styles.scroll}>
          <table className={styles.table}>
            <tbody>
              {list.data.data.map((q) => (
                <tr key={q.id}>
                  <td className={styles.wrap}>
                    <span className={styles.clip}>{q.promptText}</span>
                    <span className="hint">
                      {taskLabel(q.taskType)} · {t.essays(q.timesSeen)} · {shortDate(q.createdAt)}
                      {q.imageUrl && <> · {m.common.chartAlt}</>}
                    </span>
                  </td>
                  <td>{q.hiddenAt && <span className="chip">{t.hidden}</span>}</td>
                  <td>
                    {mergeFrom ? (
                      mergeFrom.id !== q.id &&
                      mergeFrom.taskType === q.taskType && (
                        <button className="btn btn-primary btn-sm" onClick={() => merge(q)}>
                          {t.keep}
                        </button>
                      )
                    ) : (
                      <div className="row" style={{ flexWrap: "nowrap" }}>
                        <button
                          className="btn btn-ghost btn-sm"
                          onClick={() => act(() => api.admin.setQuestionHidden(q.id, !q.hiddenAt), m.adminPortal.saved)}
                        >
                          {q.hiddenAt ? t.show : t.hide}
                        </button>
                        <button className="btn btn-ghost btn-sm" onClick={() => setMergeFrom(q)}>
                          {t.merge}
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {list.data && <Pager page={list.data.page} totalPages={list.data.totalPages} onChange={(page) => setFilter((f) => ({ ...f, page }))} />}
    </div>
  );
}

function AddQuestion({ onAdded }: { onAdded: () => void }) {
  const api = useApi();
  const toast = useToast();
  const m = useT();
  const t = m.adminPortal.questions;
  const [taskType, setTaskType] = useState<TaskType>("task_2");
  const [prompt, setPrompt] = useState("");
  const [chart, setChart] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const add = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.admin.createQuestion({ taskType, promptText: prompt.trim(), image: taskType === "task_1" ? (chart ?? undefined) : undefined });
      toast(t.added);
      setPrompt("");
      setChart(null);
      onAdded();
    } catch (err) {
      setError(describeError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="card stack" onSubmit={add}>
      <h2 className={styles.h2}>{t.add}</h2>
      <TaskToggle value={taskType} onChange={setTaskType} />
      <div className="field">
        <label className="label" htmlFor="new-prompt">
          {t.prompt}
        </label>
        <textarea
          id="new-prompt"
          className="textarea"
          rows={5}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          minLength={20}
          maxLength={4000}
          required
        />
        <span className="hint">{t.promptHint}</span>
      </div>
      {taskType === "task_1" && (
        <div className="row">
          <ChartPicker file={chart} onChange={setChart} />
        </div>
      )}
      <button className="btn btn-primary" style={{ justifySelf: "start" }} disabled={busy || prompt.trim().length < 20}>
        <Icon name="add" /> {busy ? t.adding : t.addButton}
      </button>
      {error && (
        <p className="alert alert-danger" role="alert">
          <Icon name="error" /> {error}
        </p>
      )}
    </form>
  );
}
