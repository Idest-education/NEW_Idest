import type { Metadata } from "next";
import { cookies } from "next/headers";
import { LOCALE_COOKIE, MESSAGES, parseLocale, type Locale } from "./locale";
import type { Messages } from "./messages/en";

export async function serverLocale(): Promise<Locale> {
  return parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
}

export const serverMessages = async (): Promise<Messages> => MESSAGES[await serverLocale()];

/** `export const generateMetadata = pageTitle("help")` gives a page its title in the visitor's language. */
export const pageTitle =
  (key: keyof Messages["meta"]) =>
  async (): Promise<Metadata> => ({ title: (await serverMessages()).meta[key] as string });
