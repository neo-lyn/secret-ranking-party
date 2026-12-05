"use client";
import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { ApiError } from "@/lib/client-request";
import {
  LOCALE_COOKIE,
  translate,
  type Locale,
  type MessageKey,
  type MessageParams,
} from "@/lib/i18n";
import { GameError } from "@/lib/party/errors";

type I18n = {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: (key: MessageKey, params?: MessageParams) => string;
  // 잡은 오류를 현재 언어 문장으로
  errorText: (error: unknown) => string;
};

const I18nContext = createContext<I18n | null>(null);

export function I18nProvider({
  initialLocale,
  children,
}: {
  initialLocale: Locale;
  children: React.ReactNode;
}) {
  const [locale, setLocaleState] = useState(initialLocale);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    document.documentElement.lang = next;
    document.title = translate(next, "appName");
    document.cookie = `${LOCALE_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
  }, []);

  const value = useMemo<I18n>(() => {
    const t = (key: MessageKey, params?: MessageParams) => translate(locale, key, params);
    const errorText = (error: unknown): string => {
      if (error instanceof ApiError || error instanceof GameError) {
        const text = t(error.code, error.params);
        return error.detail ? `${text} ${errorText(error.detail)}` : text;
      }
      return t("serverError");
    };
    return { locale, setLocale, t, errorText };
  }, [locale, setLocale]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const context = useContext(I18nContext);
  if (!context) throw new Error("useI18n must be used inside I18nProvider");
  return context;
}
