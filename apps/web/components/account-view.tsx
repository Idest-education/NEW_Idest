"use client";

import { useClerk } from "@clerk/nextjs";
import { useState, type FormEvent } from "react";
import { describeError, type Profile } from "../lib/api";
import { shortDate } from "../lib/format";
import { useApi } from "../lib/use-api";
import { useT } from "../lib/i18n";
import { Icon } from "./icon";
import { useAccount } from "./session";
import { useToast } from "./toast";

export function AccountView() {
  const { profile, reloadProfile } = useAccount();
  const t = useT().account;
  if (!profile) return null;
  return (
    <div className="page page-narrow">
      <h1 className="page-title">{t.title}</h1>
      <NameForm key={profile.displayName} profile={profile} onSaved={reloadProfile} />
      {(profile.role === "teacher" || profile.role === "learner") && <DeleteAccount email={profile.email} />}
    </div>
  );
}

function NameForm({ profile, onSaved }: { profile: Profile; onSaved: () => void }) {
  const api = useApi();
  const [name, setName] = useState(profile.displayName);
  const toast = useToast();
  const m = useT();
  const t = m.account;
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({});

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setState({ busy: true });
    try {
      await api.updateMe(name.trim());
      setState({});
      toast(t.nameSaved);
      onSaved();
    } catch (err) {
      setState({ error: describeError(err) });
    }
  };

  return (
    <form className="card stack" onSubmit={save}>
      <h2 style={{ fontSize: "var(--fs-18)" }}>{t.profile}</h2>
      <div className="field">
        <label className="label" htmlFor="display-name">
          {t.name}
        </label>
        <input
          id="display-name"
          className="input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={100}
          required
          autoComplete="name"
        />
      </div>
      <p className="hint">
        {profile.email} · {m.role[profile.role]} · {t.joined(shortDate(profile.createdAt))}
      </p>
      <div className="row">
        <button className="btn btn-primary" disabled={state.busy || !name.trim() || name.trim() === profile.displayName}>
          {state.busy ? m.common.saving : m.common.save}
        </button>
      </div>
      {state.error && (
        <p className="alert alert-danger" role="alert">
          <Icon name="error" /> {state.error}
        </p>
      )}
    </form>
  );
}

function DeleteAccount({ email }: { email: string }) {
  const api = useApi();
  const { signOut } = useClerk();
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const t = useT().account;

  const remove = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.deleteMe(confirm.trim());
      await signOut({ redirectUrl: "/" });
    } catch (err) {
      setError(describeError(err));
      setBusy(false);
    }
  };

  return (
    <form className="card stack" onSubmit={remove} style={{ borderColor: "var(--danger)" }}>
      <h2 style={{ fontSize: "var(--fs-18)" }}>{t.deleteTitle}</h2>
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
          placeholder={email}
          autoComplete="off"
        />
      </div>
      <button
        className="btn btn-danger"
        style={{ justifySelf: "start" }}
        disabled={busy || confirm.trim().toLowerCase() !== email.toLowerCase()}
      >
        {busy ? t.deleting : t.deleteMine}
      </button>
      {error && (
        <p className="alert alert-danger" role="alert">
          <Icon name="error" /> {error}
        </p>
      )}
    </form>
  );
}
