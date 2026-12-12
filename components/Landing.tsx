"use client";
import { ArrowRight, Crown, Plus } from "lucide-react";
import { roomPath } from "@/lib/room-path";
import type { SavedParty } from "@/lib/saved-parties";
import { useI18n } from "./i18n";
import { HeroVideo } from "./HeroVideo";

// 낱말의 첫 글자를 모으면 '순정파'
const HERO_WORDS = ["heroWord1", "heroWord2", "heroWord3"] as const;

export function Landing({
  savedParties,
  onCreate,
  onJoin,
}: {
  savedParties: Record<string, SavedParty>;
  onCreate: (opener: HTMLElement) => void;
  onJoin: (opener: HTMLElement) => void;
}) {
  const { t, locale } = useI18n();
  // 강퇴된 파티는 돌아갈 수 없으니 뺌. 마지막 것은 맨 위 배너로, 그 앞 3개는 최근 목록으로
  const joinable = Object.entries(savedParties).filter(([, saved]) => !saved.kicked);
  const [latestCode, latest] = joinable.at(-1) ?? ["", null];
  const recent = joinable.slice(-4, -1).reverse();

  return (
    <main className="landing">
      {latest && (
        <a className="return-banner" href={roomPath(latestCode, { asHost: !!latest.hostToken })}>
          {latest.hostToken && <Crown size={18} aria-label={t("roleHost")} />}
          <strong>{t("returnToParty", { name: latest.partyName || latestCode })}</strong>
          <ArrowRight size={20} />
        </a>
      )}
      <section className="hero">
        <div className="hero-copy">
          <p className="hero-eyebrow">{t("heroEyebrow")}</p>
          <h1 className="hero-title">
            {HERO_WORDS.map((key) => {
              const [initial, ...rest] = Array.from(t(key));
              return (
                <span key={key}>
                  <b className="hero-initial">{initial}</b>
                  {rest.join("")}
                </span>
              );
            })}
          </h1>
          <p className="hero-description">{t("heroDescription")}</p>
          <div className="hero-actions">
            <button className="button primary" onClick={(event) => onCreate(event.currentTarget)}>
              <Plus size={20} />
              {t("createParty")}
            </button>
            <button className="button secondary" onClick={(event) => onJoin(event.currentTarget)}>
              {t("joinWithCode")}
            </button>
          </div>
          <p className="hero-note">{t("heroNote")}</p>
          {recent.length > 0 && (
            <div className="resume">
              <span>{t("recentParties")}</span>
              {recent.map(([code, saved]) => (
                <a key={code} href={roomPath(code, { asHost: !!saved.hostToken })}>
                  {saved.hostToken && <Crown size={13} aria-label={t("roleHost")} />}
                  {saved.partyName || code}
                  <ArrowRight size={14} />
                </a>
              ))}
            </div>
          )}
        </div>
        <HeroVideo key={locale} />
      </section>

      <ol className="how-it-works" aria-label={t("howItWorks")}>
        <li>
          <strong>{t("stepGatherTitle")}</strong>
          <span>{t("stepGatherBody")}</span>
        </li>
        <li>
          <strong>{t("stepVoteTitle")}</strong>
          <span>{t("stepVoteBody")}</span>
        </li>
        <li>
          <strong>{t("stepGuessTitle")}</strong>
          <span>{t("stepGuessBody")}</span>
        </li>
      </ol>
    </main>
  );
}
