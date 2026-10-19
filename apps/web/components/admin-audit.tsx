"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { dateTime } from "../lib/format";
import { useApi, useLoad } from "../lib/use-api";
import { useT } from "../lib/i18n";
import { Icon } from "./icon";
import { Pager } from "./pager";
import styles from "./admin-view.module.css";

const EMPTY = { eventType: "", actorId: "", entityId: "", from: "", to: "" };
const UUID = /^[0-9a-f-]{36}$/i;

/** Where an audited item can be opened in the portal, if anywhere. */
const hrefFor = (entityType: string, id: string) =>
  entityType === "submission" ? `/admin/essays/${id}` : entityType === "user" ? `/admin/users/${id}` : null;

export function AdminAudit() {
  const api = useApi();
  const portal = useT().adminPortal;
  const t = portal.audit;
  const types = useLoad("admin-event-types", api.admin.eventTypes);
  const [form, setForm] = useState(EMPTY);
  const [query, setQuery] = useState({ ...EMPTY, page: 1 });
  const { data, error } = useLoad(`admin-audit:${JSON.stringify(query)}`, () =>
    api.admin.audit({
      page: query.page,
      eventType: query.eventType || undefined,
      actorId: UUID.test(query.actorId) ? query.actorId : undefined,
      entityId: UUID.test(query.entityId) ? query.entityId : undefined,
      // Dates are days in the admin's time zone; `to` covers the whole day.
      from: query.from ? new Date(`${query.from}T00:00:00`).toISOString() : undefined,
      to: query.to ? new Date(`${query.to}T23:59:59.999`).toISOString() : undefined,
    }),
  );

  const apply = (e: FormEvent) => {
    e.preventDefault();
    setQuery({ ...form, actorId: form.actorId.trim(), entityId: form.entityId.trim(), page: 1 });
  };
  const field = (key: keyof typeof EMPTY) => ({
    value: form[key],
    onChange: (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value })),
  });

  return (
    <div className="page">
      <h1 className="page-title">{t.title}</h1>
      <form className={styles.filters} onSubmit={apply} role="search">
        <div className="field">
          <label className="label" htmlFor="a-event">
            {t.event}
          </label>
          <select id="a-event" className="select" {...field("eventType")}>
            <option value="">{t.anyEvent}</option>
            {types.data?.map((e) => (
              <option key={e} value={e}>
                {e}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label className="label" htmlFor="a-actor">
            {t.actor}
          </label>
          <input id="a-actor" className="input" {...field("actorId")} />
        </div>
        <div className="field">
          <label className="label" htmlFor="a-entity">
            {t.entity}
          </label>
          <input id="a-entity" className="input" {...field("entityId")} />
        </div>
        <div className="field">
          <label className="label" htmlFor="a-from">
            {t.from}
          </label>
          <input id="a-from" type="date" className="input" {...field("from")} />
        </div>
        <div className="field">
          <label className="label" htmlFor="a-to">
            {t.to}
          </label>
          <input id="a-to" type="date" className="input" {...field("to")} />
        </div>
        <button className="btn btn-secondary" style={{ flex: "0 0 auto" }}>
          <Icon name="search" /> {portal.search}
        </button>
      </form>
      {error && (
        <p className="alert alert-danger" role="alert">
          <Icon name="error" /> {error}
        </p>
      )}
      {!data && !error && <div className="skeleton" style={{ height: 240 }} />}
      {data?.data.length === 0 && <p className="muted">{t.empty}</p>}
      {data && data.data.length > 0 && (
        <div className={styles.scroll}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">{t.time}</th>
                <th scope="col">{t.who}</th>
                <th scope="col">{t.event}</th>
                <th scope="col">{t.item}</th>
                <th scope="col">{t.details}</th>
              </tr>
            </thead>
            <tbody>
              {data.data.map((e) => {
                const href = hrefFor(e.entityType, e.entityId);
                return (
                  <tr key={e.id}>
                    <td className="num">{dateTime(e.createdAt)}</td>
                    <td>{e.actor ? <Link href={`/admin/users/${e.actor.id}`}>{e.actor.email}</Link> : t.system}</td>
                    <td>{e.eventType}</td>
                    <td>
                      {e.entityType}{" "}
                      {href ? (
                        <Link href={href} className="hint">
                          {e.entityId.slice(0, 8)}
                        </Link>
                      ) : (
                        <span className="hint">{e.entityId.slice(0, 8)}</span>
                      )}
                    </td>
                    <td className={styles.wrap}>
                      <code className="hint">{e.metadata ? JSON.stringify(e.metadata) : ""}</code>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {data && <Pager page={data.page} totalPages={data.totalPages} onChange={(page) => setQuery((q) => ({ ...q, page }))} />}
    </div>
  );
}
