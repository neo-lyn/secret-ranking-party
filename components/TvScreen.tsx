"use client";
import { useState } from "react";
import { Check, LockKeyhole, Maximize } from "lucide-react";
import { isPartyGone, isTvKeyRejected } from "@/hooks/usePartyRoom";
import { quizQuestion, revealedAnswerText, revealHeadline } from "@/lib/i18n/quiz-text";
import { withSharedRanks } from "@/lib/party/rules";
import type { PartyView, RoundView } from "@/lib/party/view";
import { useI18n } from "./i18n";
import { RankingList, ReasonList } from "./room/RoundResult";
import { AutoScroll, Avatar, QrCode } from "./ui";

function Lobby({ view, invite }: { view: PartyView; invite: string }) {
  const { t } = useI18n();
  return (
    <div className="tv-lobby">
      <div className="tv-lobby-join">
        {invite && <QrCode value={invite} label={t("inviteQr")} />}
        <div>
          <span className="tv-kicker">{t("tvScanToJoin")}</span>
          <h1>{view.name}</h1>
          <p>
            {t("tvOrEnterCode")} <strong className="tv-big-code">{view.code}</strong>
          </p>
        </div>
      </div>
      <div className="tv-lobby-members">
        {view.members.map((member, index) => (
          <span key={member.id}>
            <Avatar name={member.name} index={index} />
            {member.name}
          </span>
        ))}
      </div>
      <p className="tv-lobby-count">
        {t("tvLobbyCount", { people: view.members.length, questions: view.queueCount })}
      </p>
    </div>
  );
}

function LiveRound({ view, round }: { view: PartyView; round: RoundView }) {
  const { t } = useI18n();
  const guessing = round.phase === "guess";
  const submitted = round.submittedCount;
  const total = round.expectedCount;
  // 본인 퀴즈의 대상 (맞히기를 쉼)
  const sittingOutName = guessing && round.quizMode === "voter" ? round.targetPerson : null;
  let status = t("tvGuessNow");
  if (round.phase === "vote") status = t("tvVoteNow");
  else if (round.phase === "locked") status = t("votingClosedTitle");

  return (
    <div className="tv-center tv-live">
      <span className="tv-kicker">
        {t("questionNumber", { number: view.roundCount })} · {status}
      </span>
      <h1>{round.title}</h1>
      {guessing && (
        <div className="tv-quiz-prompt">
          <h2>{quizQuestion(round, round.type, t)}</h2>
        </div>
      )}
      {round.phase === "locked" &&
        (round.quizDraft ? (
          <div className="tv-draft">
            <span>{round.quizDraft.random ? t("randomQuiz") : t("thisQuiz")}</span>
            <h2>{quizQuestion(round.quizDraft, round.type, t)}</h2>
            <p>{t("tvStartsWhenHostConfirms")}</p>
          </div>
        ) : (
          <div className="tv-locked">
            <LockKeyhole size={30} />
            <p>{t("tvPickingQuiz")}</p>
          </div>
        ))}
      <div className="tv-progress">
        <div>
          <strong>{submitted}</strong>
          <span>{t(guessing ? "tvGuessedCount" : "tvVotedCount", { total })}</span>
        </div>
        <div className="progress-track">
          <i style={{ width: `${(submitted / Math.max(total, 1)) * 100}%` }} />
        </div>
        {round.phase !== "locked" && (
          <div className="tv-submitters" aria-label={t("submissions")}>
            {view.members.map((member) => {
              const done = guessing ? member.guessed : member.voted;
              if (member.name === sittingOutName)
                return (
                  <span key={member.id} className="sitting-out">
                    {member.name}
                    <em>{t("sittingOut")}</em>
                  </span>
                );
              return (
                <span key={member.id} className={done ? "done" : ""}>
                  {done && <Check size={14} />}
                  {member.name}
                </span>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function Reveal({ view, round }: { view: PartyView; round: RoundView }) {
  const { t } = useI18n();
  return (
    <div className="tv-result">
      <span className="tv-kicker">{t("tvAnswerFor", { number: view.roundCount })}</span>
      <p className="tv-result-question">{round.title}</p>
      <p className="tv-answer-label">{revealHeadline(round, t)}</p>
      <h1 className="reveal-answer">{revealedAnswerText(round, t)}</h1>
      <div className="tv-result-details">
        <div className="tv-rankings">
          <h3>{t("allVotes")}</h3>
          <AutoScroll>
            <RankingList round={round} />
          </AutoScroll>
        </div>
        <ReasonList round={round} autoScroll />
      </div>
    </div>
  );
}

function FinalScores({ view }: { view: PartyView }) {
  const { t } = useI18n();
  return (
    <div className="tv-center">
      <span className="tv-kicker">{t("partyOver")}</span>
      <h1>{t("finalScores")}</h1>
      <div className="tv-winners">
        {withSharedRanks(view.scores)
          .slice(0, 8)
          .map((row) => (
            <span key={row.id} className={row.rank === 1 && row.score > 0 ? "is-first" : ""}>
              <em>{t("placeLabel", { place: row.rank })}</em>
              {row.name}
              <b>{t("points", { count: row.score })}</b>
            </span>
          ))}
      </div>
      <p className="tv-ended-note">{t("tvResultsOnPhones")}</p>
    </div>
  );
}

// 함께 보는 TV 화면. 누가 보는지 모르니 공개 정보만 보여 줌
// 없는 파티·틀린 키일 때 지난 화면(view)은 usePartyRoom이 비워서 넘김
export function TvScreen({
  view,
  invite,
  error,
}: {
  view: PartyView | null;
  invite: string;
  error: unknown;
}) {
  const { t, errorText } = useI18n();
  const [fullscreenError, setFullscreenError] = useState("");
  const gone = isPartyGone(error);
  const keyRejected = isTvKeyRejected(error);
  const round = view?.round;

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      setFullscreenError(t("fullscreenUnavailable"));
    }
  }

  // 없는 파티·틀린 키는 가운데에 크게 보여 주므로 배너는 생략
  const showsErrorInCenter = gone || keyRejected;
  let stage: React.ReactNode;
  if (keyRejected) {
    stage = (
      <div className="tv-center">
        <h1>{t("tvKeyInvalidTitle")}</h1>
        <p className="tv-ended-note">{t("tvKeyInvalid")}</p>
      </div>
    );
  } else if (gone) {
    stage = (
      <div className="tv-center">
        <h1>{t("partyNotFoundTitle")}</h1>
        <p className="tv-ended-note">{t("partyNotFoundHelp")}</p>
      </div>
    );
  } else if (!view) {
    stage = (
      <div className="tv-center">
        <span className="loading-orbit" />
        <h1>{t("loadingParty")}</h1>
      </div>
    );
  } else if (view.ended) stage = <FinalScores view={view} />;
  else if (!round) stage = <Lobby view={view} invite={invite} />;
  else if (round.phase === "reveal") stage = <Reveal view={view} round={round} />;
  else stage = <LiveRound view={view} round={round} />;

  return (
    <main
      className={`tv-stage ${round?.phase === "guess" ? "tv-guess" : ""} ${round?.phase === "reveal" ? "tv-reveal" : ""}`}
    >
      <header className="tv-header">
        <div>
          <a href="/" className="tv-brand" aria-label={t("appName")}>
            {t("appShortName")}
          </a>
          <span>{view?.name ?? t("sharedScreen")}</span>
        </div>
        {view && (
          <div className="tv-code">
            <span>{t("joinCode")}</span>
            <strong>{view.code}</strong>
          </div>
        )}
        <button onClick={toggleFullscreen} aria-label={t("fullscreen")} className="icon-button">
          <Maximize size={23} />
        </button>
      </header>
      {!!error && !showsErrorInCenter && (
        <div className="tv-error" role="alert">
          {errorText(error)}
        </div>
      )}
      {fullscreenError && (
        <div className="tv-error" role="alert">
          {fullscreenError}
        </div>
      )}
      {stage}
    </main>
  );
}
