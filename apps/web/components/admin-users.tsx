"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { shortDate } from "../lib/format";
import { useApi, useLoad } from "../lib/use-api";
import { useT } from "../lib/i18n";
import { Icon } from "./icon";
import { PAGE_SIZE, Pager } from "./pager";
import styles from "./admin-view.module.css";

export function AdminUsers() {
  const api = useApi();
  const m = useT();
  const t = m.adminPortal.users;
  const [draft, setDraft] = useState("");
  const [filter, setFilter] = useState({ q: "", role: "", status: "", page: 1 });
  const { data, error } = useLoad(`admin-users:${JSON.stringify(filter)}`, () =>
    api.admin.users({ ...filter, limit: PAGE_SIZE }),
  );

  const search = (e: FormEvent) => {
    e.preventDefault();
    setFilter((f) => ({ ...f, q: draft.trim(), page: 1 }));
  };

  return (
    <div className="page">
      <h1 className="page-title">{t.title}</h1>
      <form className={styles.filters} onSubmit={search} role="search">
        <div className="field">
          <label className="label" htmlFor="user-q">
            {m.adminPortal.search}
          </label>
          <input id="user-q" className="input" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={t.searchPlaceholder} />
        </div>
        <div className="field">
          <label className="label" htmlFor="user-role">
            {t.role}
          </label>
          <select id="user-role" className="select" value={filter.role} onChange={(e) => setFilter((f) => ({ ...f, role: e.target.value, page: 1 }))}>
            <option value="">{t.anyRole}</option>
            {(["teacher", "learner", "admin", "student"] as const).map((r) => (
              <option key={r} value={r}>
                {m.role[r]}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label className="label" htmlFor="user-status">
            {t.status}
          </label>
          <select id="user-status" className="select" value={filter.status} onChange={(e) => setFilter((f) => ({ ...f, status: e.target.value, page: 1 }))}>
            <option value="">{t.anyStatus}</option>
            {(["active", "suspended", "deleted"] as const).map((s) => (
              <option key={s} value={s}>
                {m.adminPortal.userStatus[s]}
              </option>
            ))}
          </select>
        </div>
        <button className="btn btn-secondary" style={{ flex: "0 0 auto" }}>
          <Icon name="search" /> {m.adminPortal.search}
        </button>
      </form>
      {error && (
        <p className="alert alert-danger" role="alert">
          <Icon name="error" /> {error}
        </p>
      )}
      {!data && !error && <div className="skeleton" style={{ height: 240 }} />}
      {data && data.data.length === 0 && <p className="muted">{t.empty}</p>}
      {data && data.data.length > 0 && (
        <div className={styles.scroll}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">{t.name}</th>
                <th scope="col">{t.email}</th>
                <th scope="col">{t.role}</th>
                <th scope="col">{t.status}</th>
                <th scope="col">{t.joined}</th>
              </tr>
            </thead>
            <tbody>
              {data.data.map((u) => (
                <tr key={u.id}>
                  <td>
                    <Link href={`/admin/users/${u.id}`}>{u.displayName}</Link>
                  </td>
                  <td>{u.email}</td>
                  <td>{m.role[u.role]}</td>
                  <td>
                    <span className={`chip ${u.status === "active" ? "" : "chip-danger"}`}>{m.adminPortal.userStatus[u.status]}</span>
                  </td>
                  <td className="num">{shortDate(u.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && <Pager page={data.page} totalPages={data.totalPages} onChange={(page) => setFilter((f) => ({ ...f, page }))} />}
    </div>
  );
}
