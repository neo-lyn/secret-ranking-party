import { en } from "./en";
import { ko, type MessageParams, type Messages } from "./ko";

export type { MessageParams };

export type Locale = "ko" | "en";
export type MessageKey = keyof Messages;
export type Translate = (key: MessageKey, params?: MessageParams) => string;

export const LOCALES: Locale[] = ["ko", "en"];
// 언어 버튼에 보이는 이름 (각 언어로)
export const LOCALE_NAMES: Record<Locale, string> = { ko: "한국어", en: "English" };
export const LOCALE_COOKIE = "locale";

const catalogs: Record<Locale, Messages> = { ko, en };

export function translate(locale: Locale, key: MessageKey, params: MessageParams = {}): string {
  // 새 버전 서버가 모르는 오류 키를 보내도 화면이 멈추지 않게
  const message = catalogs[locale][key] ?? catalogs[locale].serverError;
  if (typeof message === "function") return message(params);
  return message.replace(/\{(\w+)\}/g, (_, name: string) => String(params[name] ?? ""));
}

// 저장된 선택 우선, 없으면 브라우저 언어 (한국어 외에는 영어)
export function pickLocale(saved: string | undefined, acceptLanguage: string | null): Locale {
  if (saved === "ko" || saved === "en") return saved;
  return acceptLanguage?.toLowerCase().startsWith("ko") ? "ko" : "en";
}
