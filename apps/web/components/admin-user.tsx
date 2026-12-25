"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { describeError, type AdminUser as User, type Role } from "../lib/api";
import { band, dateTime, shortDate, taskLabel } from "../lib/format";
import { useApi, useLoad } from "../lib/use-api";
import { useT } from "../lib/i18n";
import { useAccount } from "./session";
import { useToast } from "./toast";
import { Icon } from "./icon";
import { PAGE_SIZE, Pager } from "./pager";
import styles from "./admin-view.module.css";

export function AdminUser({ id }: { id: string }) {
  const api = useApi();
  const { profile } = useAccount();
  const user = useLoad(`admin-user:${id}`, () => api.admin.user(id));
  const m = useT();
  const t = m.adminPortal.user;
  const u = user.data;
  const self = profile?.id === id;

  return (
    <div className="page">
      <Link href="/admin/users" className="btn btn-ghost btn-sm" style={{ justifySelf: "start" }}>
        <Icon name="arrow_back" /> {t.back}
      </Link>
      {user.error && (
        <p className="alert alert-danger" role="alert">
          <Icon name="error" /> {user.error}
        </p>
      )}
      {!u && !user.error && <div className="skeleton" style={{ height: 200 }} />}
      {u && (
        <>
          <div className="page-head">
            <div className="stack" style={{ gap: 4 }}>
              <h1 className="page-title">{u.displayName}</h1>
              <p className="hint">
                {u.email} · {m.role[u.role]} · {t.lastActive}: {u.lastActiveAt ? dateTime(u.lastActiveAt) : t.never}
              </p>
            </div>
            <span className={`chip ${u.status === "active" ? "chip-ok" : "chip-danger"}`}>{m.adminPortal.userStatus[u.status]}</span>
          </div>
          <section className={styles.tiles} aria-label={t.essays}>
            {Object.entries(u.counts)
              .filter(([key]) => key !== "graders") // graders are hidden
              .map(([key, n]) => (
              <div key={key} className={styles.tile}>
                <span className={`${styles.value} num`}>{n}</span>
                <span className="hint">{t.counts[key]}</span>
              </div>
            ))}
          </section>
          {self ? <p className="alert">{t.self}</p> : u.status !== "deleted" && <Actions user={u} onChange={user.reload} />}
          <Essays id={id} />
        </>
      )}
    </div>
  );
}

function Actions({ user, onChange }: { user: User; onChange: () => void }) {
  const api = useApi();
  const toast = useToast();
  const m = useT();
  const t = m.adminPortal.user;
  const [role, setRole] = useState<Role>(user.role);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [confirm, setConfirm] = useState("");

  const run = async (action: () => Promise<unknown>, after?: (result: unknown) => void) => {
    setBusy(true);
    setError(null);
    try {
      const result = await action();
      if (after) after(result);
      else {
        toast(m.adminPortal.saved);
        onChange();
      }
    } catch (err) {
      setError(describeError(err));
    } finally {
      setBusy(false);
    }
  };

  const impersonate = () =>
    run(
      () => api.admin.impersonate(user.id),
      (r) => {
        const { url, token } = r as { url: string | null; token: string | null };
        setLink(url ?? `${window.location.origin}/sign-in?__clerk_ticket=${encodeURIComponent(token ?? "")}`);
      },
    );

  const remove = (e: FormEvent) => {
    e.preventDefault();
    void run(() => api.admin.deleteUser(user.id, confirm.trim()));
  };

  return (
    <>
      <section className="card stack">
        <div className={styles.filters}>
          <div className="field">
            <label className="label" htmlFor="role">
              {m.adminPortal.users.role}
            </label>
            <select id="role" className="select" value={role} onChange={(e) => setRole(e.target.value as Role)}>
              {(["teacher", "learner", "admin"] as const).map((r) => (
                <option key={r} value={r}>
                  {m.role[r]}
                </option>
              ))}
            </select>
          </div>
          <button
            className="btn btn-secondary"
            style={{ flex: "0 0 auto" }}
            disabled={busy || role === user.role}
            onClick={() => run(() => api.admin.setRole(user.id, role))}
          >
            {t.changeRole}
          </button>
        </div>
        <p className="hint">{t.suspendHint}</p>
        <div className="row">
          {user.status === "active" ? (
            <button className="btn btn-secondary" disabled={busy} onClick={() => run(() => api.admin.suspend(user.id))}>
              <Icon name="block" /> {t.suspend}
            </button>
          ) : (
            <button className="btn btn-secondary" disabled={busy} onClick={() => run(() => api.admin.reactivate(user.id))}>
              <Icon name="lock_open" /> {t.reactivate}
            </button>
          )}
          {user.role !== "admin" && user.status === "active" && (
            <button className="btn btn-secondary" disabled={busy} onClick={impersonate}>
              <Icon name="switch_account" /> {t.impersonate}
            </button>
          )}
        </div>
        {user.role !== "admin" && <p className="hint">{t.impersonateHint}</p>}
        {link && (
          <div className="row">
            <a className="btn btn-primary btn-sm" href={link} target="_blank" rel="noreferrer">
              <Icon name="open_in_new" /> {t.impersonateOpen}
            </a>
            <button
              className="btn btn-ghost btn-sm"
              onClick={() => void navigator.clipboard.writeText(link).then(() => toast(t.copied))}
            >
              <Icon name="content_copy" /> {t.copyLink}
            </button>
          </div>
        )}
        {error && (
          <p className="alert alert-danger" role="alert">
            <Icon name="error" /> {error}
          </p>
        )}
      </section>
      <form className="card stack" onSubmit={remove} style={{ borderColor: "var(--danger)" }}>
        <h2 className={styles.h2}>{t.deleteTitle}</h2>
        <p className="muted">{t.deleteBody}</p>
        <div className="field">
          <label className="label" htmlFor="confirm-email">
            {t.confirm}
          </label>
          <input
            id="confirm-email"
            className="input"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            placeholder={user.email}
            autoComplete="off"
          />
        </div>
        <button
          className="btn btn-danger"
          style={{ justifySelf: "start" }}
          disabled={busy || confirm.trim().toLowerCase() !== user.email.toLowerCase()}
        >
          {busy ? t.deleting : t.delete}
        </button>
      </form>
    </>
  );
}

function Essays({ id }: { id: string }) {
  const api = useApi();
  const [page, setPage] = useState(1);
  const { data, error } = useLoad(`admin-user-essays:${id}:${page}`, () => api.admin.userEssays(id, page, PAGE_SIZE));
  const m = useT();
  const t = m.adminPortal.user;
  return (
    <section className="stack" aria-labelledby="essays-h">
      <h2 id="essays-h" className={styles.h2}>
        {t.essays}
      </h2>
      {error && <p className="muted">{error}</p>}
      {data?.data.length === 0 && <p className="muted">{t.noEssays}</p>}
      {data && data.data.length > 0 && (
        <div className={styles.scroll}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">{m.adminPortal.essay.prompt}</th>
                <th scope="col">Task</th>
                <th scope="col">AI</th>
                <th scope="col">{m.adminPortal.users.status}</th>
                <th scope="col">{m.adminPortal.audit.time}</th>
              </tr>
            </thead>
            <tbody>
              {data.data.map((s) => (
                <tr key={s.id}>
                  <td className={styles.wrap}>
                    <Link href={`/admin/essays/${s.id}`} className={styles.clip}>
                      {s.taskPrompt}
                    </Link>
                    <span className="hint">{t.source[s.source]}</span>
                  </td>
                  <td>{taskLabel(s.taskType)}</td>
                  <td className="num">{band(s.aiScores?.overall)}</td>
                  <td>{m.status[s.status]}</td>
                  <td className="num">{shortDate(s.submittedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && <Pager page={data.page} totalPages={data.totalPages} onChange={setPage} />}
    </section>
  );
}
