"use client";
import { Check } from "lucide-react";
import type { RoundView } from "@/lib/party/view";
import { useI18n } from "../i18n";
import { AutoScroll } from "../ui";
import { answerLabel, revealedAnswerText, revealHeadline } from "@/lib/i18n/quiz-text";

export function RankingList({ round }: { round: RoundView }) {
  const { t } = useI18n();
  return (
    <div className="ranking-list">
      {round.rankings?.map((row) => (
        <div key={row.answer} className="ranking-row">
          <span
            className={`rank-number ${round.quizMode === "answer" && row.rank === round.target ? "target" : ""}`}
          >
            {row.rank}
          </span>
          <strong>{row.answer}</strong>
          <span className="vote-bar">
            <i style={{ width: `${(row.votes / Math.max(round.voteCount, 1)) * 100}%` }} />
          </span>
          <span>{t("votesCount", { count: row.votes })}</span>
        </div>
      ))}
    </div>
  );
}

// 익명 이유. 득표 순서대로 답마다 묶어서 한 줄에 하나씩
export function ReasonList({
  round,
  autoScroll = false,
}: {
  round: RoundView;
  autoScroll?: boolean;
}) {
  const { t } = useI18n();
  const reasons = round.reasons ?? [];
  if (!reasons.length) return null;
  const groups = (round.rankings ?? [])
    .map(({ answer, votes }) => ({
      answer,
      votes,
      texts: reasons.filter((reason) => reason.answer === answer).map((reason) => reason.text),
    }))
    .filter((group) => group.texts.length);

  const list = groups.map((group) => (
    <div key={group.answer} className="reason-group">
      {/* 이름만 쓰면 그 사람이 쓴 이유로 보일 수 있어서 '~에 투표한 이유'로 */}
      <h4>
        {t("reasonGroupTitle", { answer: group.answer })}
        <span>{t("votesCount", { count: group.votes })}</span>
      </h4>
      <ul>
        {group.texts.map((text, index) => (
          <li key={index}>“{text}”</li>
        ))}
      </ul>
    </div>
  ));

  return (
    <section className="reasons-section">
      <h3>{t("reasonsTitle")}</h3>
      <p className="field-note">{t("reasonsAnonymous")}</p>
      {autoScroll ? (
        <AutoScroll className="reason-groups">{list}</AutoScroll>
      ) : (
        <div className="reason-groups">{list}</div>
      )}
    </section>
  );
}

// 공개된 정답, 전체 득표 순위, 익명 이유
export function RoundResult({ round, isPlayer }: { round: RoundView; isPlayer: boolean }) {
  const { t } = useI18n();
  const isRankQuiz = round.quizMode === "rank";
  const answer = revealedAnswerText(round, t);
  const guessedRight = !!round.myGuess && !!round.answers?.includes(round.myGuess);

  let outcome = "";
  if (!round.scored) outcome = t("roundNotScored");
  else if (isPlayer && round.sittingOut) outcome = t("sittingOutThisQuiz");
  else if (isPlayer && !round.myGuess) outcome = t("noGuessThisTime");
  else if (isPlayer && guessedRight) outcome = t("guessedRight");
  else if (isPlayer)
    outcome = t("guessedWrong", { guess: answerLabel(round.myGuess!, isRankQuiz, t) });

  return (
    <section className="result-panel">
      <span className="pill">
        <Check size={14} />
        {t("phaseReveal")}
      </span>
      <p className="result-question">{round.title}</p>
      <span className="result-rank">{revealHeadline(round, t)}</span>
      <h2 className="reveal-answer">{answer}</h2>
      {outcome && <p className={`my-result ${guessedRight ? "is-correct" : ""}`}>{outcome}</p>}
      <div className="result-ranking">
        <h3>{t("allVotes")}</h3>
        <RankingList round={round} />
        <p className="field-note">{t("tiesShareRank")}</p>
      </div>
      <ReasonList round={round} />
    </section>
  );
}
