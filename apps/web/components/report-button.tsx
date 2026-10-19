"use client";

import { useId, useState } from "react";
import { describeError, REPORT_REASONS, type ReportReason } from "../lib/api";
import { useApi } from "../lib/use-api";
import { useT } from "../lib/i18n";
import { Icon } from "./icon";

/** A small "Report" link that opens a one-question form for the admins. */
export function ReportButton({ entityType, entityId }: { entityType: "question" | "exam"; entityId: string }) {
  const api = useApi();
  const m = useT();
  const t = m.report;
  const id = useId();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ReportReason>("wrong");
  const [details, setDetails] = useState("");
  const [state, setState] = useState<{ busy?: boolean; sent?: boolean; error?: string }>({});

  const send = async () => {
    setState({ busy: true });
    try {
      await api.report({ entityType, entityId, reason, details: details.trim() || undefined });
      setState({ sent: true });
    } catch (err) {
      setState({ error: describeError(err) });
    }
  };

  if (state.sent) return <p className="hint" role="status">{t.sent}</p>;
  if (!open) {
    return (
      <button type="button" className="btn btn-ghost btn-sm" style={{ justifySelf: "start" }} onClick={() => setOpen(true)}>
        <Icon name="flag" /> {t.button}
      </button>
    );
  }
  return (
    // Not a <form>: it sits inside the practice and exam forms, and forms can't nest.
    <div className="card stack" role="group" aria-label={t.title}>
      <div className="field">
        <label className="label" htmlFor={`${id}-reason`}>
          {t.reason}
        </label>
        <select id={`${id}-reason`} className="select" value={reason} onChange={(e) => setReason(e.target.value as ReportReason)}>
          {REPORT_REASONS.map((r) => (
            <option key={r} value={r}>
              {t.reasons[r]}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label className="label" htmlFor={`${id}-details`}>
          {t.details}
        </label>
        <textarea id={`${id}-details`} className="textarea" rows={2} maxLength={1000} value={details} onChange={(e) => setDetails(e.target.value)} />
      </div>
      <div className="row">
        <button type="button" className="btn btn-secondary btn-sm" disabled={state.busy} onClick={() => void send()}>
          {state.busy ? m.common.sending : m.common.send}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>
          {m.common.cancel}
        </button>
      </div>
      {state.error && (
        <p className="alert alert-danger" role="alert">
          <Icon name="error" /> {state.error}
        </p>
      )}
    </div>
  );
}
