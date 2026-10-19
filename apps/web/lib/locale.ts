// Shared by server and client code: which languages exist and how the choice is stored.
import { en, type Messages } from "./messages/en";
import { vi } from "./messages/vi";

export type Locale = "en" | "vi";
export const MESSAGES: Record<Locale, Messages> = { en, vi };
/** Read by the root layout so the first render is already in the right language. */
export const LOCALE_COOKIE = "idest-locale";
export const LOCALE_NAMES: Record<Locale, string> = { en: "English", vi: "Tiếng Việt" };
/** English unless the visitor picked Vietnamese. */
export const parseLocale = (value?: string | null): Locale => (value === "vi" ? "vi" : "en");
export const dateLocaleOf = (locale: Locale) => (locale === "vi" ? "vi-VN" : "en-GB");

// For client code outside React (API error copy, date formatting). I18nProvider keeps it in step with the UI.
let current: Locale = "en";
export const setCurrentLocale = (l: Locale) => {
  current = l;
};
export const messages = (): Messages => MESSAGES[current];
export const dateLocale = () => dateLocaleOf(current);
