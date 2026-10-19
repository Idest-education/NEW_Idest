"use client";

import { useAuth } from "@clerk/nextjs";
import Link from "next/link";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import type { Profile } from "../lib/api";
import { roleAllows, type Access } from "../lib/access";
import { useApi, useLoad } from "../lib/use-api";
import { useT } from "../lib/i18n";
import { Mascot, type MascotMood } from "./mascot";

interface Account {
  loaded: boolean;
  signedIn: boolean;
  /** Read from the server, which also creates the user row on first sign-in. */
  profile?: Profile;
  profileError?: string;
  reloadProfile: () => void;
  /** Bumped after a new grading or batch, so the sidebar refetches. */
  recentsVersion: number;
  bumpRecents: () => void;
}

const AccountContext = createContext<Account | null>(null);

export function AccountProvider({ children }: { children: ReactNode }) {
  const { isLoaded, isSignedIn, userId } = useAuth();
  const api = useApi();
  const me = useLoad(isSignedIn ? `me:${userId}` : null, api.me);
  const [recentsVersion, setRecentsVersion] = useState(0);
  const bumpRecents = useCallback(() => setRecentsVersion((v) => v + 1), []);
  const value = useMemo<Account>(
    () => ({
      loaded: isLoaded,
      signedIn: Boolean(isSignedIn),
      profile: me.data,
      profileError: me.error,
      reloadProfile: me.reload,
      recentsVersion,
      bumpRecents,
    }),
    [isLoaded, isSignedIn, me.data, me.error, me.reload, recentsVersion, bumpRecents],
  );
  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>;
}

export function useAccount(): Account {
  const account = useContext(AccountContext);
  if (!account) throw new Error("useAccount needs <AccountProvider>");
  return account;
}

export const isTeacher = (p?: Profile) => p?.role === "teacher" || p?.role === "admin";

/** Shows children once the server confirms the role. Never redirects, so a brand-new account is not bounced. */
export function RoleGate({ access, children }: { access: Access; children: ReactNode }) {
  const { loaded, signedIn, profile, profileError, reloadProfile } = useAccount();
  const m = useT();
  const t = m.session;

  if (loaded && !signedIn) {
    return (
      <Notice mood="idle" title={t.signInToContinue}>
        <Link className="btn btn-primary" href="/sign-in">
          {m.common.signIn}
        </Link>
      </Notice>
    );
  }
  if (profileError && !profile) {
    return (
      <Notice mood="oops" title={t.accountError} body={profileError}>
        <button className="btn btn-secondary" onClick={reloadProfile}>
          {m.common.tryAgain}
        </button>
      </Notice>
    );
  }
  if (!profile) {
    return (
      <div className="page page-narrow" aria-busy="true" style={{ justifyItems: "center", paddingTop: 80 }}>
        <Mascot mood="busy" size={80} />
        <p className="muted" role="status">
          {t.settingUp}
        </p>
      </div>
    );
  }
  if (!roleAllows(access, profile.role)) {
    return (
      <Notice
        mood="lost"
        title={access === "admin" ? t.adminOnly : t.teacherOnly}
        body={t.stillSingle}
      >
        <Link className="btn btn-primary" href="/">
          {t.goGrading}
        </Link>
      </Notice>
    );
  }
  return children;
}

export function Notice({
  mood,
  title,
  body,
  children,
}: {
  mood: MascotMood;
  title: string;
  body?: string;
  children?: ReactNode;
}) {
  return (
    <div className="page page-narrow">
      <div className="card stack" style={{ justifyItems: "start", padding: 32 }}>
        <Mascot mood={mood} size={72} />
        <h1 style={{ fontSize: "var(--fs-22)" }}>{title}</h1>
        {body && <p className="muted">{body}</p>}
        {children && <div className="row">{children}</div>}
      </div>
    </div>
  );
}
