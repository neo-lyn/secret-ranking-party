import type { Metadata, Viewport } from "next";
import { cookies, headers } from "next/headers";
import { I18nProvider } from "@/components/i18n";
import { LOCALE_COOKIE, pickLocale, translate } from "@/lib/i18n";
import "./globals.css";

async function requestLocale() {
  const [cookieStore, headerList] = await Promise.all([cookies(), headers()]);
  return pickLocale(cookieStore.get(LOCALE_COOKIE)?.value, headerList.get("accept-language"));
}

export async function generateMetadata(): Promise<Metadata> {
  const locale = await requestLocale();
  const title = translate(locale, "appName");
  return {
    title,
    description: translate(locale, "metaDescription"),
    icons: { icon: "/favicon.svg" },
    openGraph: { title, description: translate(locale, "metaDescription"), type: "website" },
  };
}

export const viewport: Viewport = {
  themeColor: "#2854ED",
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await requestLocale();
  return (
    <html lang={locale}>
      <body>
        <I18nProvider initialLocale={locale}>{children}</I18nProvider>
      </body>
    </html>
  );
}
