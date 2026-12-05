"use client";
import { useState } from "react";
import { ArrowLeft, BookOpen, Download, Trophy } from "lucide-react";
import type { PartyView } from "@/lib/party/view";
import { useI18n } from "./i18n";
import { withSharedRanks } from "@/lib/party/rules";

function PdfButton({ view, label }: { view: PartyView; label: string }) {
  const { t, locale, errorText } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function download() {
    setBusy(true);
    setError(null);
    try {
      // pdf-lib가 커서 누를 때만 불러오기
      const { downloadPartyPdf } = await import("@/lib/report");
      await downloadPartyPdf(view, locale);
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="pdf-download">
      <button className="button secondary" disabled={busy} onClick={download}>
        <Download size={17} />
        {busy ? t("makingPdf") : label}
      </button>
      {!!error && (
        <p role="alert" className="inline-error">
          {errorText(error)}
        </p>
      )}
    </div>
  );
}

// 파티 끝: 우승자와 최종 점수
export function FinalResults({
  view,
  onShowHistory,
}: {
  view: PartyView;
  onShowHistory: () => void;
}) {
  const { t } = useI18n();
  const ranked = withSharedRanks(view.scores);
  const winners = ranked.filter((row) => row.rank === 1 && row.score > 0);
  const answerCount = view.history.reduce((sum, round) => sum + round.voteCount, 0);

  return (
    <section className="end-summary">
      <span className="role-label">{t("partyOver")}</span>
      <div className="winner-card">
        <Trophy size={34} aria-hidden="true" />
        <span>{winners.length > 1 ? t("jointWinners") : t("todaysWinner")}</span>
        <h2>{winners.length ? winners.map((winner) => winner.name).join(" · ") : t("noWinner")}</h2>
        <p>
          {winners.length ? t("winnerScore", { count: winners[0].score }) : t("nobodyGuessedRight")}
        </p>
      </div>
      <p>
        {t("partySummary", {
          people: view.members.length,
          questions: view.completedCount,
          answers: answerCount,
        })}
      </p>
      <section className="final-score-panel">
        <h3>{t("finalScores")}</h3>
        <p className="field-note">{t("scoringRule")}</p>
        <div className="final-standings">
          {ranked.map((row) => (
            <div
              key={row.id}
              className={`${winners.includes(row) ? "winner" : ""} ${row.id === view.memberId ? "is-me" : ""}`}
            >
              <span>{t("placeLabel", { place: row.rank })}</span>
              <strong>{row.name}</strong>
              <b>{t("points", { count: row.score })}</b>
            </div>
          ))}
        </div>
      </section>
      <div className="result-actions">
        <button className="button primary" onClick={onShowHistory}>
          <BookOpen size={18} />
          {t("resultsByQuestion")}
        </button>
        <PdfButton view={view} label={t("savePdf")} />
      </div>
      {view.queueCount > 0 && (
        <p className="field-note">{t("unplayedQuestions", { count: view.queueCount })}</p>
      )}
      <p className="field-note">{t("resultsKeptForAWeek")}</p>
    </section>
  );
}

// 공개된 질문별 전체 순위와 이유
export function RoundHistory({ view, onBack }: { view: PartyView; onBack: () => void }) {
  const { t } = useI18n();
  const [selectedId, setSelectedId] = useState(view.history.at(-1)?.id);
  const selected = view.history.find((round) => round.id === selectedId) ?? view.history.at(-1);
  const selectedNumber = selected ? view.history.indexOf(selected) + 1 : 0;

  return (
    <section className="history-browser">
      <div className="history-heading">
        <div>
          <button className="quiet-link" onClick={onBack}>
            <ArrowLeft size={15} />
            {view.ended ? t("backToFinalResults") : t("backToParty")}
          </button>
          <h2>{t("resultsByQuestion")}</h2>
          <p>{t("resultsByQuestionHelp", { count: view.completedCount })}</p>
        </div>
        {!!selected && <PdfButton view={view} label={t("saveAllPdf")} />}
      </div>
      {!selected ? (
        // 공개된 질문이 있는데 목록이 비었으면 아직 불러오는 중
        <div className="queue-empty">
          {view.completedCount ? t("loadingParty") : t("noResultsYet")}
        </div>
      ) : (
        <div className="history-grid">
          <nav className="history-nav" aria-label={t("pickQuestion")}>
            {view.history.map((round, index) => (
              <button
                className={round.id === selected.id ? "active" : ""}
                key={round.id}
                onClick={() => setSelectedId(round.id)}
              >
                <span>
                  {t("questionNumber", { number: index + 1 })}
                  {round.closedEarly && ` · ${t("closedEarly")}`}
                </span>
                <strong>{round.title}</strong>
                <small>{t("answersCount", { count: round.voteCount })}</small>
              </button>
            ))}
          </nav>
          <article className="history-detail">
            <div className="history-detail-top">
              <span>
                {t("questionNumber", { number: selectedNumber })} ·{" "}
                {t("answersCount", { count: selected.voteCount })}
              </span>
              <PdfButton view={{ ...view, history: [selected] }} label={t("thisQuestionPdf")} />
            </div>
            <h3>{selected.title}</h3>
            {selected.closedEarly && (
              <p className="history-early">
                {t("closedEarlyHelp")} {!selected.scored && t("roundNotScored")}
              </p>
            )}
            {!selected.rankings?.length ? (
              <p className="queue-empty">{t("noAnswers")}</p>
            ) : (
              <div className="history-ranks">
                {selected.rankings.map((row) => {
                  const reasons = (selected.reasons ?? []).filter(
                    (reason) => reason.answer === row.answer,
                  );
                  return (
                    <section key={row.answer}>
                      <header>
                        <span>{t("placeLabel", { place: row.rank })}</span>
                        <h4>{row.answer}</h4>
                        <b>{t("votesCount", { count: row.votes })}</b>
                      </header>
                      {reasons.map((reason, index) => (
                        <blockquote key={index}>{reason.text}</blockquote>
                      ))}
                      {!reasons.length && <p className="field-note">{t("noReasons")}</p>}
                    </section>
                  );
                })}
              </div>
            )}
            <p className="field-note">{t("tiesAndAnonymity")}</p>
          </article>
        </div>
      )}
    </section>
  );
}
