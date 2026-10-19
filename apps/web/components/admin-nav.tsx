"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useT } from "../lib/i18n";
import styles from "./admin-view.module.css";

const TABS = [
  ["/admin", "overview"],
  ["/admin/users", "users"],
  ["/admin/questions", "questions"],
  ["/admin/moderation", "moderation"],
  ["/admin/models", "models"],
  ["/admin/audit", "audit"],
  ["/admin/settings", "settings"],
] as const;

export function AdminNav() {
  const pathname = usePathname();
  const t = useT().adminPortal.nav;
  // A user's page and an essay belong to the Users tab.
  const active = (href: string) =>
    href === "/admin" ? pathname === href : pathname.startsWith(href) || (href === "/admin/users" && pathname.startsWith("/admin/essays"));
  return (
    <nav className={styles.tabs} aria-label={t.aria}>
      {TABS.map(([href, key]) => (
        <Link key={href} href={href} className={styles.tab} aria-current={active(href) ? "page" : undefined}>
          {t[key]}
        </Link>
      ))}
    </nav>
  );
}
