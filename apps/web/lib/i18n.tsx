"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { LOCALE_COOKIE, MESSAGES, setCurrentLocale, type Locale } from "./locale";
import type { Messages } from "./messages/en";

const I18nContext = createContext<{ locale: Locale; setLocale: (l: Locale) => void }>({
  locale: "en",
  setLocale: () => {},
});

/** `initial` comes from the cookie the server read, so there is no flash of the wrong language. */
export function I18nProvider({ initial, children }: { initial: Locale; children: ReactNode }) {
  const [locale, setState] = useState(initial);
  const router = useRouter();
  setCurrentLocale(locale);
  const setLocale = useCallback(
    (l: Locale) => {
      document.cookie = `${LOCALE_COOKIE}=${l}; path=/; max-age=31536000; samesite=lax`;
      document.documentElement.lang = l;
      setCurrentLocale(l);
      setState(l);
      // Server-rendered parts (page titles, not-found) pick up the cookie on refresh.
      router.refresh();
    },
    [router],
  );
  const value = useMemo(() => ({ locale, setLocale }), [locale, setLocale]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export const useLocale = () => useContext(I18nContext);
export const useT = (): Messages => MESSAGES[useContext(I18nContext).locale];
