"use client";
import { useI18n } from "@/components/i18n";
import { SiteHeader } from "@/components/layout";

const contact = "neolyn.contact@gmail.com";
const effectiveDate = "2026-12-06";

export default function PrivacyPage() {
  const { t } = useI18n();
  return (
    <div className="app-shell">
      <SiteHeader>
        <a className="quiet-link" href="/">
          {t("home")}
        </a>
      </SiteHeader>
      <main className="privacy-page">
        <h1>{t("privacyTitle")}</h1>
        <p>{t("privacyIntro")}</p>
        <section>
          <h2>{t("privacyRules")}</h2>
          <p>{t("privacyRulesBody")}</p>
        </section>
        <section>
          <h2>{t("privacyVisibility")}</h2>
          <p>{t("privacyVisibilityBody")}</p>
          <p>{t("privacySharing")}</p>
        </section>
        <section>
          <h2>{t("privacyData")}</h2>
          <p>{t("privacyDataBody")}</p>
          <p>{t("privacyRetention")}</p>
        </section>
        <section>
          <h2>{t("privacyBrowser")}</h2>
          <p>{t("privacyBrowserBody")}</p>
        </section>
        <section>
          <h2>{t("privacyCloud")}</h2>
          <p>{t("privacyCloudBody")}</p>
          <p>{t("privacyTransfer")}</p>
          <p>{t("privacyLimit")}</p>
          <p>
            <a
              className="privacy-link"
              href="https://www.cloudflare.com/privacypolicy/"
              rel="noreferrer"
            >
              {t("privacyCloudPolicy")}
            </a>
            {" · "}
            <a className="privacy-link" href="mailto:privacyquestions@cloudflare.com">
              {t("privacyCloudContact")}
            </a>
          </p>
          <a
            className="privacy-link"
            href="https://developers.cloudflare.com/d1/reference/time-travel/"
            rel="noreferrer"
          >
            {t("privacyBackup")}
          </a>
        </section>
        <section>
          <h2>{t("privacyContact")}</h2>
          <p>{t("privacyContactBody")}</p>
          <p>{t("privacyEmail")}</p>
          <a className="privacy-link" href={`mailto:${contact}`}>
            {contact}
          </a>
        </section>
        <p>
          {t("privacyEffectiveDate")} <time dateTime={effectiveDate}>{effectiveDate}</time>
        </p>
      </main>
    </div>
  );
}
