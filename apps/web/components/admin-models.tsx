"use client";

import { useState } from "react";
import { describeError, type ModelStatus } from "../lib/api";
import { shortDate } from "../lib/format";
import { useApi, useLoad } from "../lib/use-api";
import { useT } from "../lib/i18n";
import { useToast } from "./toast";
import { Icon } from "./icon";
import styles from "./admin-view.module.css";

export function AdminModels() {
  const api = useApi();
  const toast = useToast();
  const m = useT().adminPortal;
  const t = m.models;
  const { data, error, reload } = useLoad("admin-models", api.admin.models);
  const [failed, setFailed] = useState<string | null>(null);

  const setStatus = async (id: string, status: ModelStatus) => {
    setFailed(null);
    try {
      await api.admin.setModelStatus(id, status);
      toast(m.saved);
      reload();
    } catch (err) {
      setFailed(describeError(err));
    }
  };

  return (
    <div className="page">
      <h1 className="page-title">{t.title}</h1>
      <p className="muted">{t.note}</p>
      {(failed ?? error) && (
        <p className="alert alert-danger" role="alert">
          <Icon name="error" /> {failed ?? error}
        </p>
      )}
      {!data && !error && <div className="skeleton" style={{ height: 200 }} />}
      {data?.length === 0 && <p className="muted">{t.empty}</p>}
      {data && data.length > 0 && (
        <div className={styles.scroll}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">{t.model}</th>
                <th scope="col">{t.provider}</th>
                <th scope="col">{t.task}</th>
                <th scope="col">{t.results}</th>
                <th scope="col">{t.added}</th>
                <th scope="col">{t.status}</th>
              </tr>
            </thead>
            <tbody>
              {data.map((v) => (
                <tr key={v.id}>
                  <td>
                    {v.modelName} <span className="hint">{v.modelVersion}</span>
                  </td>
                  <td>{v.provider}</td>
                  <td>{v.taskType}</td>
                  <td className="num">{v.resultCount}</td>
                  <td className="num">{shortDate(v.createdAt)}</td>
                  <td>
                    <select
                      className="select"
                      aria-label={`${t.status}: ${v.modelName} ${v.modelVersion}`}
                      value={v.status}
                      onChange={(e) => void setStatus(v.id, e.target.value as ModelStatus)}
                    >
                      {(["experimental", "active", "retired"] as const).map((s) => (
                        <option key={s} value={s}>
                          {t.statuses[s]}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
