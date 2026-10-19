"use client";

import { useClerk } from "@clerk/nextjs";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { band, bandTone, groupByDate, type Tone } from "../lib/format";
import { setTheme, useTheme } from "../lib/theme";
import { useLocale, useT } from "../lib/i18n";
import { LOCALE_NAMES, type Locale } from "../lib/locale";
import type { Messages } from "../lib/messages/en";
import { useApi, useLoad } from "../lib/use-api";
import { Icon } from "./icon";
import Image from "next/image";
import welcomeMascot from "../public/illustrations/welcome-mascot.webp";
import { Logo } from "./logo";
import { Menu } from "./menu";
import { Announcement } from "./announcement";
import { PageHelp } from "./page-help";
import { isTeacher, useAccount } from "./session";
import styles from "./shell.module.css";

const DESKTOP = "(min-width: 900px)";

export function Shell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawer = useRef<HTMLDialogElement>(null);
  const m = useT();
  const t = m.shell;

  useEffect(() => {
    drawer.current?.close();
  }, [pathname]);

  // Exam links fill the screen: no sidebar to wander off through.
  if (pathname.startsWith("/x/")) return <main id="main">{children}</main>;

  const openNav = () => {
    if (window.matchMedia(DESKTOP).matches) setCollapsed(false);
    else {
      setDrawerOpen(true);
      drawer.current?.showModal();
    }
  };

  return (
    <div className={styles.shell} data-collapsed={collapsed || undefined}>
      <a className={styles.skip} href="#main">
        {t.skip}
      </a>
      <aside className={styles.sidebar} aria-label={t.sidebar}>
        <Sidebar onHide={() => setCollapsed(true)} hideLabel={t.collapse} />
      </aside>
      <dialog
        ref={drawer}
        className={styles.drawer}
        aria-label={t.menu}
        onClick={(e) => e.target === drawer.current && drawer.current?.close()}
        onClose={() => setDrawerOpen(false)}
      >
        {/* Rendered only while open, so the sidebar's data is not fetched twice. */}
        {drawerOpen && <Sidebar onHide={() => drawer.current?.close()} hideLabel={t.closeMenu} />}
      </dialog>
      <div className={styles.main}>
        <header className={styles.topbar}>
          <button className="btn btn-ghost btn-icon" aria-label={t.openMenu} onClick={openNav}>
            <Icon name="menu" />
          </button>
          <Link href="/" className={styles.topLogo} aria-label={t.home}>
            <Logo />
          </Link>
          <Link href="/" className="btn btn-ghost btn-icon" aria-label={m.common.newGrading}>
            <Icon name="edit_square" />
          </Link>
        </header>
        <main id="main" className={styles.content} tabIndex={-1}>
          <Announcement />
          {children}
          <PageHelp floating />
        </main>
      </div>
    </div>
  );
}

function Sidebar({ onHide, hideLabel }: { onHide: () => void; hideLabel: string }) {
  const pathname = usePathname();
  const { signedIn, profile } = useAccount();
  const teacher = isTeacher(profile);
  const member = teacher || profile?.role === "learner";
  const current = (href: string) => (pathname === href ? "page" : undefined);
  const m = useT();
  const t = m.shell;

  return (
    <div className={styles.side}>
      <div className={styles.sideHead}>
        <Link href="/" aria-label={t.home}>
          <Logo />
        </Link>
        <button className="btn btn-ghost btn-icon" aria-label={hideLabel} onClick={onHide}>
          <Icon name="left_panel_close" />
        </button>
      </div>

      <nav className={styles.nav} aria-label={t.mainNav}>
        <Link href="/" className={styles.navItem} aria-current={current("/")}>
          <Icon name="edit_square" /> {m.common.newGrading}
        </Link>
        <Link href="/practice" className={styles.navItem} aria-current={current("/practice")}>
          <Icon name="menu_book" /> {t.practice}
        </Link>
        {teacher && (
          <>
            <Link href="/batches/new" className={styles.navItem} aria-current={current("/batches/new")}>
              <Icon name="upload_file" /> {t.newBatch}
            </Link>
            <Link href="/batches" className={styles.navItem} aria-current={current("/batches")}>
              <Icon name="stacks" /> {t.batches}
            </Link>
            <Link href="/exams" className={styles.navItem} aria-current={current("/exams")}>
              <Icon name="timer" /> {t.exams}
            </Link>
            <Link href="/graders" className={styles.navItem} aria-current={current("/graders")}>
              <Icon name="rule" /> {t.graders}
            </Link>
          </>
        )}
        {profile?.role === "learner" && (
          <Link href="/progress" className={styles.navItem} aria-current={current("/progress")}>
            <Icon name="trending_up" /> {t.progress}
          </Link>
        )}
        {member && (
          <Link href="/history" className={styles.navItem} aria-current={current("/history")}>
            <Icon name="history" /> {t.history}
          </Link>
        )}
      </nav>

      <div className={styles.recents}>{member ? <Recents teacher={teacher} /> : !signedIn && <SignInCard />}</div>

      <div className={styles.sideFoot}>{signedIn ? <AccountMenu /> : <ThemeMenu />}</div>
    </div>
  );
}

interface Recent {
  key: string;
  href: string;
  title: string;
  date: string;
  icon: string;
  meta: string;
  tone?: Tone;
}

function Recents({ teacher }: { teacher: boolean }) {
  const api = useApi();
  const pathname = usePathname();
  const { recentsVersion } = useAccount();
  const m = useT();
  const { data, error } = useLoad(`recents:${recentsVersion}:${teacher}`, async (): Promise<Recent[]> => {
    const [mine, batches] = await Promise.all([api.mine(1, 20), teacher ? api.batches() : []]);
    return [
      ...mine.data.map((g) => ({
        key: `g${g.id}`,
        href: `/r/${g.id}`,
        title: g.taskPrompt,
        date: g.submittedAt,
        icon: "description",
        meta: g.aiScores ? band(g.aiScores.overall) : "",
        tone: g.aiScores ? bandTone(g.aiScores.overall) : undefined,
      })),
      ...batches.map((b) => ({
        key: `b${b.id}`,
        href: `/batches/${b.id}`,
        title: b.name,
        date: b.createdAt,
        icon: "stacks",
        meta: "",
      })),
    ].sort((a, b) => b.date.localeCompare(a.date));
  });

  if (error && !data) return <p className={styles.recentsNote}>{m.shell.recentsError}</p>;
  if (!data) return <div className="skeleton" style={{ height: 96, margin: "0 8px" }} />;
  if (data.length === 0) return <p className={styles.recentsNote}>{teacher ? m.shell.recentsEmpty : m.shell.recentsEmptyLearner}</p>;

  return (
    <>
      {groupByDate(data, (r) => r.date).map((group) => (
        <section key={group.label} className={styles.group} aria-label={m.dateGroup[group.label]}>
          <h2 className={styles.groupLabel}>{m.dateGroup[group.label]}</h2>
          <ul>
            {group.items.map((r) => (
              <li key={r.key}>
                <Link href={r.href} className={styles.recent} aria-current={pathname === r.href ? "page" : undefined}>
                  <Icon name={r.icon} />
                  <span className={styles.recentTitle}>{r.title}</span>
                  {r.meta && <span className={`${styles.recentMeta} num ${r.tone ? `tone-${r.tone}` : ""}`}>{r.meta}</span>}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

function SignInCard() {
  const t = useT();
  return (
    <div className={styles.signIn}>
      <Image src={welcomeMascot} alt="" sizes="220px" style={{ width: "100%", height: "auto", maxWidth: "100%" }} />
      <p className={styles.signInTitle}>{t.shell.signInTitle}</p>
      <p className="hint">{t.shell.signInBody}</p>
      <Link href="/sign-in" className="btn btn-primary btn-sm">
        {t.common.signIn}
      </Link>
    </div>
  );
}

function themeItems(theme: string, t: Messages["shell"]) {
  return [
    { label: t.light, icon: <Icon name="light_mode" />, onSelect: () => setTheme("light"), checked: theme === "light" },
    { label: t.dark, icon: <Icon name="dark_mode" />, onSelect: () => setTheme("dark"), checked: theme === "dark" },
    { label: t.system, icon: <Icon name="contrast" />, onSelect: () => setTheme("system"), checked: theme === "system" },
  ];
}

function languageItems(locale: Locale, setLocale: (l: Locale) => void) {
  return (Object.keys(LOCALE_NAMES) as Locale[]).map((l) => ({
    label: LOCALE_NAMES[l],
    icon: <Icon name="translate" />,
    onSelect: () => setLocale(l),
    checked: locale === l,
  }));
}

function ThemeMenu() {
  const theme = useTheme();
  const { locale, setLocale } = useLocale();
  const m = useT();
  const t = m.shell;
  return (
    <Menu
      label={t.preferences}
      trigger={
        <>
          <Icon name="contrast" /> <span className={styles.footLabel}>{t.preferences}</span>
        </>
      }
      items={[...themeItems(theme, t), "separator", ...languageItems(locale, setLocale)]}
    />
  );
}

function AccountMenu() {
  const { profile } = useAccount();
  const { signOut } = useClerk();
  const router = useRouter();
  const theme = useTheme();
  const { locale, setLocale } = useLocale();
  const m = useT();
  const t = m.shell;
  const name = profile?.displayName || profile?.email || t.account;

  return (
    <Menu
      label={t.accountMenu}
      trigger={
        <>
          <span className={styles.avatar} aria-hidden="true">
            {name.slice(0, 1).toUpperCase()}
          </span>
          <span className={styles.footText}>
            <span className={styles.footLabel}>{name}</span>
            {profile && <span className="hint">{m.role[profile.role]}</span>}
          </span>
          <Icon name="unfold_more" className="muted" />
        </>
      }
      items={[
        { label: t.account, icon: <Icon name="person" />, onSelect: () => router.push("/account") },
        { label: t.help, icon: <Icon name="help" />, onSelect: () => router.push("/help") },
        ...(profile?.role === "admin"
          ? [{ label: t.analytics, icon: <Icon name="monitoring" />, onSelect: () => router.push("/admin") }]
          : []),
        "separator",
        ...themeItems(theme, t),
        "separator",
        ...languageItems(locale, setLocale),
        "separator",
        { label: t.signOut, icon: <Icon name="logout" />, onSelect: () => void signOut({ redirectUrl: "/" }) },
      ]}
    />
  );
}
