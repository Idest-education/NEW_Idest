"use client";

import Link from "next/link";
import { useState } from "react";
import { CRITERIA, describeError } from "../lib/api";
import { useT } from "../lib/i18n";
import { useApi, useLoad } from "../lib/use-api";
import { Icon } from "./icon";
import { Mascot } from "./mascot";
import { useToast } from "./toast";
import styles from "./lists.module.css";

/** The teacher's custom graders. */
export function GradersView() {
  const api = useApi();
  const toast = useToast();
  const t = useT().graders;
  const [version, setVersion] = useState(0);
  const { data, error } = useLoad(`graders:${version}`, api.graders);
  const [confirming, setConfirming] = useState<string | null>(null);

  async function archive(id: string) {
    try {
      await api.archiveGrader(id);
      toast(t.archived);
      setVersion((v) => v + 1);
    } catch (err) {
      toast(describeError(err));
    }
    setConfirming(null);
  }

  return (
    <div className="page">
      <div className="page-head">
        <div className="stack" style={{ gap: 4 }}>
          <h1 className="page-title">{t.title}</h1>
          <p className="muted">{t.intro}</p>
        </div>
        <Link href="/graders/new" className="btn btn-primary">
          <Icon name="add" /> {t.create}
        </Link>
      </div>
      {error && !data && (
        <p className="alert alert-danger" role="alert">
          <Icon name="error" /> {error}
        </p>
      )}
      {!data && !error && <div className="skeleton" style={{ height: 200 }} />}
      {data && data.length === 0 && (
        <div className={styles.empty}>
          <Mascot mood="idle" size={96} />
          <p className={styles.emptyTitle}>{t.emptyTitle}</p>
          <p className="muted">{t.emptyBody}</p>
        </div>
      )}
      {data && data.length > 0 && (
        <ul className={styles.list}>
          {data.map((g) => (
            <li key={g.id} className={styles.item}>
              <div className={styles.main}>
                <Link href={`/graders/${g.id}`} className={styles.title}>
                  {g.name}
                </Link>
                <span className="hint">
                  {t.summary(g.latest.level, g.latest.scaleMax, g.latest.version)} ·{" "}
                  {CRITERIA.map((c) => g.latest.criteria.find((x) => x.key === c.key)?.name).join(", ")}
                </span>
              </div>
              {confirming === g.id ? (
                <span className="row">
                  <button className="btn btn-danger btn-sm" onClick={() => archive(g.id)}>
                    {t.archiveConfirm}
                  </button>
                  <button className="btn btn-ghost btn-sm" onClick={() => setConfirming(null)}>
                    {t.keep}
                  </button>
                </span>
              ) : (
                <button className="btn btn-ghost btn-sm" onClick={() => setConfirming(g.id)}>
                  {t.archive}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
