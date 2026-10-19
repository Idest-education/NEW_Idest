import { ClerkProvider } from "@clerk/nextjs";
import { viVN } from "@clerk/localizations";
import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import type { ReactNode } from "react";
import { AccountProvider } from "../components/session";
import { Shell } from "../components/shell";
import { ToastProvider } from "../components/toast";
import { I18nProvider } from "../lib/i18n";
import { serverLocale } from "../lib/server-locale";
import { MESSAGES } from "../lib/locale";
import { THEME_SCRIPT } from "../lib/theme";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({ subsets: ["latin", "vietnamese"], variable: "--font-jakarta", display: "swap" });

// Google Fonts serves only these glyphs (the list must stay sorted). Add a name here when you use a new icon.
const ICON_NAMES = [
  "add",
  "add_photo_alternate",
  "arrow_back",
  "arrow_forward",
  "arrow_upward",
  "auto_awesome",
  "block",
  "check",
  "check_circle",
  "close",
  "cloud_off",
  "co_present",
  "content_copy",
  "contrast",
  "dark_mode",
  "description",
  "download",
  "edit_square",
  "error",
  "flag",
  "group",
  "help",
  "history",
  "hourglass_top",
  "image",
  "info",
  "label",
  "left_panel_close",
  "light_mode",
  "lightbulb",
  "link",
  "lock",
  "logout",
  "mail",
  "menu",
  "menu_book",
  "monitoring",
  "person",
  "photo_camera",
  "progress_activity",
  "refresh",
  "rule",
  "school",
  "search",
  "sort",
  "stacks",
  "table",
  "timer",
  "translate",
  "trending_up",
  "tune",
  "unfold_more",
  "upload_file",
];
const ICON_FONT = `https://fonts.googleapis.com/css2?family=Material+Symbols+Rounded:opsz,wght,FILL,GRAD@24,400,0..1,0&icon_names=${ICON_NAMES.join(",")}&display=block`;

export async function generateMetadata(): Promise<Metadata> {
  const t = MESSAGES[await serverLocale()].meta;
  return {
    metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"),
    title: { default: t.title, template: "%s · Idest" },
    description: t.description,
    applicationName: "Idest",
    openGraph: { siteName: "Idest", title: t.ogTitle, description: t.ogDescription, type: "website" },
    twitter: { card: "summary_large_image" },
  };
}

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fffbf3" },
    { media: "(prefers-color-scheme: dark)", color: "#13141c" },
  ],
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const locale = await serverLocale();
  return (
    <html lang={locale} className={jakarta.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* Icon fonts must block, or the ligature names flash as text. */}
        {/* eslint-disable-next-line @next/next/google-font-display */}
        <link rel="stylesheet" href={ICON_FONT} />
      </head>
      <body>
        <ClerkProvider
          localization={locale === "vi" ? viVN : undefined}
          appearance={{
            variables: {
              // Clerk sets its own --accent on buttons, so var(--accent) would point at itself.
              colorPrimary: "var(--auth-primary)",
              colorPrimaryForeground: "var(--accent-contrast)",
              colorBackground: "var(--surface)",
              colorForeground: "var(--text)",
              colorMutedForeground: "var(--text-2)",
              colorInput: "var(--surface)",
              colorInputForeground: "var(--text)",
              colorBorder: "var(--line-strong)",
              colorDanger: "var(--danger)",
              fontFamily: "var(--font-sans)",
              borderRadius: "10px",
            },
          }}
        >
          <I18nProvider initial={locale}>
            <AccountProvider>
              <ToastProvider>
                <Shell>{children}</Shell>
              </ToastProvider>
            </AccountProvider>
          </I18nProvider>
        </ClerkProvider>
      </body>
    </html>
  );
}
