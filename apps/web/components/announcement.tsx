"use client";

import { useState } from "react";
import { useApi, useLoad } from "../lib/use-api";
import { useT } from "../lib/i18n";
import { useAccount } from "./session";
import { Icon } from "./icon";

const DISMISSED = "idest-banner-dismissed";

function dismissedId(): string | null {
  try {
    return localStorage.getItem(DISMISSED);
  } catch {
    return null;
  }
}

/** The admin's banner, until this visitor closes it. */
export function Announcement() {
  const api = useApi();
  const { profile } = useAccount();
  // Re-asked when the role is known: some banners are for teachers or learners only.
  const { data } = useLoad(`platform:${profile?.role ?? "anon"}`, api.platformStatus);
  const [closed, setClosed] = useState<string | null>(dismissedId);
  const close = useT().common.close;
  const a = data?.announcement;
  if (!a || closed === a.id) return null;

  return (
    <div className="alert row" role="status" style={{ margin: "12px 16px 0", flexWrap: "nowrap" }}>
      <Icon name="campaign" />
      <span style={{ flex: 1 }}>{a.message}</span>
      <button
        className="btn btn-ghost btn-icon btn-sm"
        aria-label={close}
        onClick={() => {
          setClosed(a.id);
          try {
            localStorage.setItem(DISMISSED, a.id);
          } catch {
            // Private mode: it stays closed for this visit only.
          }
        }}
      >
        <Icon name="close" />
      </button>
    </div>
  );
}
