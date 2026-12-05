"use client";
import { useState } from "react";
import { ArrowRight, Crown, Eye, Plus, RotateCcw } from "lucide-react";
import { content } from "@/lib/i18n/content";
import { roomPath } from "@/lib/room-path";
import type { SavedParty } from "@/lib/saved-parties";
import { useI18n } from "./i18n";
import { IntroVideo } from "./IntroVideo";
import { Avatar } from "./ui";

// 세 줄 제목. 줄마다 첫 글자를 타일에 올림 (한국어는 이어 읽으면 '순정파')
const HERO_LINES = ["heroLine1", "heroLine2", "heroLine3"] as const;

// 예시 결과판. 공개하면 3등 → 2등 → 1등 순서로 열림
function PreviewBoard() {
  const { t, locale } = useI18n();
  const [revealed, setRevealed] = useState(false);
  const preview = content[locale].landingPreview;
  const total = preview.ranking.reduce((sum, row) => sum + row.votes, 0);
  const topVotes = preview.ranking[0].votes;

  return (
    <figure className={`board ${revealed ? "is-revealed" : ""}`} aria-label={t("previewLabel")}>
      <span className="board-quiz">{preview.quiz}</span>
      <div className="board-head">
        <span>{t("previewResults")}</span>
        <span>{t("peopleVoted", { count: total })}</span>
      </div>
      <p className="board-question">{preview.question}</p>
      <ol className="board-rows">
        {preview.ranking.map((row, index) => (
          // --order로 공개 지연 (아래 줄부터)
          <li
            key={row.name}
            style={{ "--order": preview.ranking.length - 1 - index } as React.CSSProperties}
          >
            <span className="board-rank">{index + 1}</span>
            <span className="board-who">
              <Avatar name={row.name} index={index + 2} />
              {/* 가려진 동안은 스크린 리더도 읽지 않게 */}
              <span className="board-name" aria-hidden={!revealed}>
                {row.name}
              </span>
              <span className="board-mask" aria-hidden="true" />
            </span>
            <span className="board-bar">
              <i style={{ width: `${(row.votes / topVotes) * 100}%` }} />
            </span>
            <span className="board-votes">{t("votesCount", { count: row.votes })}</span>
          </li>
        ))}
      </ol>
      <button className="button primary wide" onClick={() => setRevealed(!revealed)}>
        {revealed ? <RotateCcw size={16} /> : <Eye size={17} />}
        {revealed ? t("hideAgain") : t("revealResults")}
      </button>
    </figure>
  );
}

export function Landing({
  savedParties,
  onCreate,
  onJoin,
}: {
  savedParties: Record<string, SavedParty>;
  onCreate: (opener: HTMLElement) => void;
  onJoin: (opener: HTMLElement) => void;
}) {
  const { t } = useI18n();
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
            {HERO_LINES.map((key) => {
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
          <IntroVideo />
          <p className="hero-note">
            {t("heroNote")} <a href="/demo">{t("tryDemo")}</a>
          </p>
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
        <PreviewBoard />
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
