"use client";

import { useState, type FormEvent } from "react";
import { describeError, type Audience, type Feature } from "../lib/api";
import { dateTime } from "../lib/format";
import { useApi, useLoad } from "../lib/use-api";
import { useT } from "../lib/i18n";
import { useToast } from "./toast";
import { Icon } from "./icon";
import styles from "./admin-view.module.css";

export function AdminSettings() {
  return (
    <div className="page">
      <Banner />
      <Switches />
      <Abuse />
    </div>
  );
}

function useAct() {
  const toast = useToast();
  const saved = useT().adminPortal.saved;
  const [error, setError] = useState<string | null>(null);
  const act = async (action: () => Promise<unknown>, after: () => void) => {
    setError(null);
    try {
      await action();
      toast(saved);
      after();
    } catch (err) {
      setError(describeError(err));
    }
  };
  return { act, error };
}

function Banner() {
  const api = useApi();
  const t = useT().adminPortal.settings;
  const list = useLoad("admin-announcements", api.admin.announcements);
  const [message, setMessage] = useState("");
  const [audience, setAudience] = useState<Audience>("all");
  const { act, error } = useAct();

  const show = (e: FormEvent) => {
    e.preventDefault();
    void act(
      () => api.admin.announce(message.trim(), audience),
      () => {
        setMessage("");
        list.reload();
      },
    );
  };

  return (
    <section className="card stack" aria-labelledby="banner-h">
      <h1 id="banner-h" className={styles.h2}>
        {t.banner}
      </h1>
      <p className="hint">{t.bannerHint}</p>
      <form className="stack" onSubmit={show}>
        <div className="field">
          <label className="label" htmlFor="banner-msg">
            {t.message}
          </label>
          <textarea
            id="banner-msg"
            className="textarea"
            rows={2}
            maxLength={500}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            required
          />
        </div>
        <div className={styles.filters}>
          <div className="field">
            <label className="label" htmlFor="banner-aud">
              {t.audience}
            </label>
            <select id="banner-aud" className="select" value={audience} onChange={(e) => setAudience(e.target.value as Audience)}>
              {(["all", "teacher", "learner"] as const).map((a) => (
                <option key={a} value={a}>
                  {t.audiences[a]}
                </option>
              ))}
            </select>
          </div>
          <button className="btn btn-primary" style={{ flex: "0 0 auto" }} disabled={message.trim().length < 3}>
            <Icon name="campaign" /> {t.showBanner}
          </button>
        </div>
      </form>
      {(error ?? list.error) && (
        <p className="alert alert-danger" role="alert">
          <Icon name="error" /> {error ?? list.error}
        </p>
      )}
      {list.data && list.data.length > 0 && (
        <div className={styles.scroll}>
          <table className={styles.table}>
            <tbody>
              {list.data.map((a) => (
                <tr key={a.id}>
                  <td className={styles.wrap}>
                    {a.message}
                    <span className="hint">
                      {t.audiences[a.audience]} · {dateTime(a.createdAt)}
                    </span>
                  </td>
                  <td>
                    {a.endedAt ? (
                      <span className="chip">{t.ended}</span>
                    ) : (
                      <div className="row" style={{ flexWrap: "nowrap" }}>
                        <span className="chip chip-ok">{t.running}</span>
                        <button className="btn btn-ghost btn-sm" onClick={() => act(() => api.admin.endAnnouncement(a.id), list.reload)}>
                          {t.end}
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
    </section>
  );
}

function Switches() {
  const api = useApi();
  const t = useT().adminPortal.settings;
  const { data, error, reload } = useLoad("admin-features", api.admin.features);
  const { act, error: failed } = useAct();

  return (
    <section className="card stack" aria-labelledby="switch-h">
      <h2 id="switch-h" className={styles.h2}>
        {t.switches}
      </h2>
      <p className="hint">{t.switchesHint}</p>
      {data &&
        (Object.keys(data) as Feature[]).map((key) => (
          <label key={key} className="row">
            <input
              type="checkbox"
              checked={data[key]}
              onChange={(e) => void act(() => api.admin.setFeature(key, e.target.checked), reload)}
            />
            {t.features[key] ?? key}
          </label>
        ))}
      {(failed ?? error) && (
        <p className="alert alert-danger" role="alert">
          <Icon name="error" /> {failed ?? error}
        </p>
      )}
    </section>
  );
}

function Abuse() {
  const api = useApi();
  const t = useT().adminPortal.settings;
  const heavy = useLoad("admin-heavy", () => api.admin.heavyClients(24));
  const blocks = useLoad("admin-blocks", api.admin.blocks);
  const { act, error } = useAct();
  const reload = () => {
    heavy.reload();
    blocks.reload();
  };
  const short = (hash: string) => hash.slice(0, 12);

  return (
    <section className="card stack" aria-labelledby="abuse-h">
      <h2 id="abuse-h" className={styles.h2}>
        {t.abuse}
      </h2>
      <p className="hint">{t.abuseHint}</p>
      {(error ?? heavy.error ?? blocks.error) && (
        <p className="alert alert-danger" role="alert">
          <Icon name="error" /> {error ?? heavy.error ?? blocks.error}
        </p>
      )}
      {heavy.data?.length === 0 && <p className="muted">{t.noHeavy}</p>}
      {heavy.data && heavy.data.length > 0 && (
        <div className={styles.scroll}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">{t.visitor}</th>
                <th scope="col">{t.gradings}</th>
                <th scope="col">{t.photos}</th>
                <th scope="col">{t.last}</th>
                <th scope="col" />
              </tr>
            </thead>
            <tbody>
              {heavy.data.map((c) => (
                <tr key={c.clientHash} className="num">
                  <td>
                    <code title={c.clientHash}>{short(c.clientHash)}</code>
                  </td>
                  <td>{c.gradings}</td>
                  <td>{c.transcriptions}</td>
                  <td>{dateTime(c.lastAt)}</td>
                  <td>
                    {c.blocked ? (
                      <span className="chip chip-danger">{t.blocked}</span>
                    ) : (
                      <button className="btn btn-ghost btn-sm" onClick={() => act(() => api.admin.block(c.clientHash), reload)}>
                        <Icon name="block" /> {t.block}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {blocks.data && blocks.data.length > 0 && (
        <>
          <h3 className={styles.h2}>{t.blockedList}</h3>
          <div className={styles.scroll}>
            <table className={styles.table}>
              <tbody>
                {blocks.data.map((b) => (
                  <tr key={b.id}>
                    <td>
                      <code title={b.clientHash}>{short(b.clientHash)}</code>
                    </td>
                    <td className={styles.wrap}>{b.reason}</td>
                    <td className="num">{dateTime(b.createdAt)}</td>
                    <td>
                      <button className="btn btn-ghost btn-sm" onClick={() => act(() => api.admin.unblock(b.clientHash), reload)}>
                        {t.unblock}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
