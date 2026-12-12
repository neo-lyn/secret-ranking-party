"use client";
import { ArrowUpRight } from "lucide-react";
import { useI18n } from "./i18n";
import { LanguageSwitch, Logo } from "./ui";

export function SiteHeader({
  children,
  isLanding = false,
}: {
  children?: React.ReactNode;
  isLanding?: boolean;
}) {
  const { t } = useI18n();
  return (
    <header className={isLanding ? "site-header landing-header" : "site-header"}>
      <a href="/" aria-label={t("home")}>
        <Logo />
      </a>
      {isLanding && (
        <a
          className="quiet-link github-link"
          href="https://github.com/neo-lyn/secret-ranking-party"
          target="_blank"
          rel="noopener noreferrer"
          aria-label={t("githubRepository")}
        >
          GitHub
          <ArrowUpRight size={14} aria-hidden="true" />
        </a>
      )}
      <nav>
        {children}
        <LanguageSwitch />
      </nav>
    </header>
  );
}

export function EntryPrivacy() {
  const { t } = useI18n();
  return (
    <p className="field-note privacy-note">
      {t("entryStorage")}{" "}
      <a className="privacy-link" href="/privacy" target="_blank" rel="noreferrer">
        {t("privacyTitle")}
      </a>
    </p>
  );
}

export function SiteFooter() {
  const { t } = useI18n();
  return (
    <footer className="site-footer">
      <span>{t("appName")}</span>
      <p>{t("footerRetention")}</p>
      <a className="privacy-link" href="/privacy" target="_blank" rel="noreferrer">
        {t("privacyTitle")}
      </a>
    </footer>
  );
}
