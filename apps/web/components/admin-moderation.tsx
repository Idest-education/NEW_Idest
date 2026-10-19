"use client";

import Link from "next/link";
import { useState } from "react";
import { describeError } from "../lib/api";
import { dateTime, shortDate } from "../lib/format";
import { useApi, useLoad } from "../lib/use-api";
import { useT } from "../lib/i18n";
import { useToast } from "./toast";
import { Icon } from "./icon";
import { PAGE_SIZE, Pager } from "./pager";
import styles from "./admin-view.module.css";

/** Runs an admin action, then toasts and reloads, or shows why it failed. */
function useAct(reload: () => void) {
  const toast = useToast();
  const saved = useT().adminPortal.saved;
  const [error, setError] = useState<string | null>(null);
  const act = async (action: () => Promise<unknown>) => {
    setError(null);
    try {
      await action();
      toast(saved);
      reload();
    } catch (err) {
      setError(describeError(err));
    }
  };
  return { act, error };
}

export function AdminModeration() {
  return (
    <div className="page">
      <Reports />
      <Exams />
      <Graders />
    </div>
  );
}

function Reports() {
  const api = useApi();
  const m = useT();
  const t = m.adminPortal.moderation;
  const [status, setStatus] = useState("open");
  const [page, setPage] = useState(1);
  const list = useLoad(`admin-reports:${status}:${page}`, () => api.admin.reports({ page, limit: PAGE_SIZE, status: status || undefined }));
  const { act, error } = useAct(list.reload);

  return (
    <section className="stack" aria-labelledby="reports-h">
      <div className="page-head">
        <h1 id="reports-h" className="page-title">
          {t.reports}
        </h1>
        <select
          className="select"
          aria-label={m.adminPortal.users.status}
          style={{ width: "auto" }}
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
        >
          {(["open", "resolved", "dismissed"] as const).map((s) => (
            <option key={s} value={s}>
              {t.reportStatus[s]}
            </option>
          ))}
          <option value="">{m.adminPortal.all}</option>
        </select>
      </div>
      {(error ?? list.error) && (
        <p className="alert alert-danger" role="alert">
          <Icon name="error" /> {error ?? list.error}
        </p>
      )}
      {list.data?.data.length === 0 && <p className="muted">{t.noReports}</p>}
      {list.data && list.data.data.length > 0 && (
        <div className={styles.scroll}>
          <table className={styles.table}>
            <tbody>
              {list.data.data.map((r) => (
                <tr key={r.id}>
                  <td>
                    <span className="chip">{t.entity[r.entityType]}</span>
                  </td>
                  <td className={styles.wrap}>
                    <strong>{m.report.reasons[r.reason]}</strong>
                    {r.details && <span className={styles.clip}>{r.details}</span>}
                    <span className="hint">
                      {r.question?.promptText.slice(0, 90) ??
                        (r.exam ? `${r.exam.title} · ${r.exam.owner.email}` : t.gone)}
                    </span>
                    <span className="hint">
                      {t.by(r.reporter?.email ?? m.adminPortal.anonymous)} · {dateTime(r.createdAt)}
                    </span>
                  </td>
                  <td>
                    <div className="row" style={{ flexWrap: "nowrap" }}>
                      {r.question && !r.question.hiddenAt && (
                        <button className="btn btn-ghost btn-sm" onClick={() => act(() => api.admin.setQuestionHidden(r.entityId, true))}>
                          {t.hideQuestion}
                        </button>
                      )}
                      {r.exam && !r.exam.closedAt && (
                        <button className="btn btn-ghost btn-sm" onClick={() => act(() => api.admin.closeExam(r.entityId))}>
                          {t.closeExam}
                        </button>
                      )}
                      {r.status === "open" && (
                        <>
                          <button className="btn btn-secondary btn-sm" onClick={() => act(() => api.admin.resolveReport(r.id, "resolved"))}>
                            {t.resolve}
                          </button>
                          <button className="btn btn-ghost btn-sm" onClick={() => act(() => api.admin.resolveReport(r.id, "dismissed"))}>
                            {t.dismiss}
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {list.data && <Pager page={list.data.page} totalPages={list.data.totalPages} onChange={setPage} />}
    </section>
  );
}

function Search({ id, placeholder, onSearch }: { id: string; placeholder: string; onSearch: (q: string) => void }) {
  const [draft, setDraft] = useState("");
  const label = useT().adminPortal.search;
  return (
    <form
      className="row"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        onSearch(draft.trim());
      }}
    >
      <input id={id} className="input" style={{ flex: 1 }} aria-label={label} placeholder={placeholder} value={draft} onChange={(e) => setDraft(e.target.value)} />
      <button className="btn btn-secondary">
        <Icon name="search" /> {label}
      </button>
    </form>
  );
}

function Exams() {
  const api = useApi();
  const t = useT().adminPortal.moderation;
  const [q, setQ] = useState({ q: "", page: 1 });
  const list = useLoad(`admin-exams:${q.q}:${q.page}`, () => api.admin.exams({ ...q, limit: PAGE_SIZE }));
  const { act, error } = useAct(list.reload);

  return (
    <section className="stack" aria-labelledby="exams-h">
      <h2 id="exams-h" className={styles.h2}>
        {t.exams}
      </h2>
      <Search id="exam-q" placeholder={t.examsPlaceholder} onSearch={(s) => setQ({ q: s, page: 1 })} />
      {(error ?? list.error) && <p className="alert alert-danger" role="alert">{error ?? list.error}</p>}
      {list.data?.data.length === 0 && <p className="muted">{t.noExams}</p>}
      {list.data && list.data.data.length > 0 && (
        <div className={styles.scroll}>
          <table className={styles.table}>
            <tbody>
              {list.data.data.map((e) => (
                <tr key={e.id}>
                  <td className={styles.wrap}>
                    <Link href={`/exams/${e.id}`}>{e.title}</Link>
                    <span className="hint">
                      <Link href={`/admin/users/${e.owner.id}`}>{e.owner.email}</Link> · {t.attempts(e.attemptCount)} ·{" "}
                      {t.minutes(e.durationMinutes)} · {shortDate(e.createdAt)}
                    </span>
                  </td>
                  <td>
                    {e.closedAt ? (
                      <span className="chip">{t.closed}</span>
                    ) : (
                      <button className="btn btn-ghost btn-sm" onClick={() => act(() => api.admin.closeExam(e.id))}>
                        {t.closeExam}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {list.data && <Pager page={list.data.page} totalPages={list.data.totalPages} onChange={(page) => setQ((s) => ({ ...s, page }))} />}
    </section>
  );
}

function Graders() {
  const api = useApi();
  const t = useT().adminPortal.moderation;
  const [q, setQ] = useState({ q: "", page: 1 });
  const list = useLoad(`admin-graders:${q.q}:${q.page}`, () => api.admin.graders({ ...q, limit: PAGE_SIZE }));
  const { act, error } = useAct(list.reload);

  return (
    <section className="stack" aria-labelledby="graders-h">
      <h2 id="graders-h" className={styles.h2}>
        {t.graders}
      </h2>
      <Search id="grader-q" placeholder={t.gradersPlaceholder} onSearch={(s) => setQ({ q: s, page: 1 })} />
      {(error ?? list.error) && <p className="alert alert-danger" role="alert">{error ?? list.error}</p>}
      {list.data?.data.length === 0 && <p className="muted">{t.noGraders}</p>}
      {list.data && list.data.data.length > 0 && (
        <div className={styles.scroll}>
          <table className={styles.table}>
            <tbody>
              {list.data.data.map((g) => (
                <tr key={g.id}>
                  <td className={styles.wrap}>
                    <strong>{g.name}</strong>
                    {g.latest && <span className={`${styles.clip} muted`}>{g.latest.brief}</span>}
                    <span className="hint">
                      <Link href={`/admin/users/${g.owner.id}`}>{g.owner.email}</Link>
                      {g.latest && ` · ${g.latest.level} · v${g.latest.version}`} · {shortDate(g.createdAt)}
                    </span>
                  </td>
                  <td>
                    {g.archivedAt ? (
                      <span className="chip">{t.archived}</span>
                    ) : (
                      <button className="btn btn-ghost btn-sm" onClick={() => act(() => api.admin.archiveGrader(g.id))}>
                        {t.archive}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {list.data && <Pager page={list.data.page} totalPages={list.data.totalPages} onChange={(page) => setQ((s) => ({ ...s, page }))} />}
    </section>
  );
}
