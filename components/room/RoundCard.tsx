"use client";
import { useEffect, useState } from "react";
import { Check, Coffee, EyeOff, LockKeyhole, Pencil, Users } from "lucide-react";
import type { Act } from "@/hooks/usePartyRoom";
import { LIMITS, NO_ANSWER } from "@/lib/party/types";
import type { PartyView, RoundView } from "@/lib/party/view";
import { useI18n } from "../i18n";
import { Avatar } from "../ui";
import { answerLabel, quizQuestion } from "@/lib/i18n/quiz-text";

function AnswerForm({
  round,
  guessing,
  busy,
  act,
  onDone,
}: {
  round: RoundView;
  guessing: boolean;
  busy: boolean;
  act: Act;
  onDone: () => void;
}) {
  const { t } = useI18n();
  const saved = guessing ? round.myGuess : round.myVote;
  const [choice, setChoice] = useState(saved ?? "");
  const [reason, setReason] = useState(round.myReason);

  const options = guessing ? round.guessOptions : round.options;
  const isRankQuiz = guessing && round.quizMode === "rank";
  const missingReason = !guessing && round.reasonRequired && !reason.trim();
  let submitLabel = guessing ? t("submitGuess") : t("submitVote");
  if (saved) submitLabel = t("changeToThis");
  if (busy) submitLabel = t("sending");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const sent = guessing
      ? await act({ action: "guess", roundId: round.id, answer: choice })
      : await act({ action: "vote", roundId: round.id, answer: choice, reason });
    if (sent) onDone();
  }

  return (
    <form onSubmit={submit}>
      <fieldset className="choice-grid">
        <legend className="sr-only">{guessing ? t("pickYourGuess") : t("pickYourVote")}</legend>
        {options.map((option, index) => (
          <label className={`choice ${choice === option ? "selected" : ""}`} key={option}>
            <input
              type="radio"
              name="answer"
              value={option}
              checked={choice === option}
              onChange={() => setChoice(option)}
              required
            />
            {isRankQuiz ? (
              <span className="rank-choice-mark" aria-hidden="true">
                {option === "0" ? "—" : option}
              </span>
            ) : (
              <Avatar name={option === NO_ANSWER ? "?" : option} index={index} />
            )}
            <span>{answerLabel(option, isRankQuiz, t)}</span>
            <span className="choice-check">{choice === option && <Check size={15} />}</span>
          </label>
        ))}
      </fieldset>
      {!guessing && (
        <>
          <label htmlFor="vote-reason">
            {t("whyQuestion")}{" "}
            <span className="optional">{round.reasonRequired ? t("required") : t("optional")}</span>
          </label>
          <input
            id="vote-reason"
            aria-describedby="reason-privacy vote-privacy"
            maxLength={LIMITS.reasonLength}
            value={reason}
            required={round.reasonRequired}
            onChange={(event) => setReason(event.target.value)}
            placeholder={t("reasonPlaceholder")}
          />
          <p className="field-note privacy-note" id="reason-privacy">
            {t("reasonShownAnonymously")}
          </p>
          <p className="field-note privacy-note" id="vote-privacy">
            {t("voteReveal")}
          </p>
        </>
      )}
      <button className="button primary wide" disabled={busy || !choice || missingReason}>
        {submitLabel}
      </button>
      {saved && (
        <button type="button" className="quiet-link cancel-edit" onClick={onDone}>
          {t("keepMyAnswer")}
        </button>
      )}
    </form>
  );
}

// 참가자의 현재 질문: 답하기 폼, 제출 완료 카드, 또는 대기 안내
export function RoundCard({
  view,
  round,
  busy,
  act,
}: {
  view: PartyView;
  round: RoundView;
  busy: boolean;
  act: Act;
}) {
  const { t } = useI18n();
  const guessing = round.phase === "guess";
  const saved = guessing ? round.myGuess : round.myVote;
  const [editing, setEditing] = useState(false);

  // 새 단계는 열린 폼이 아니라 제출 완료 카드부터
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset local UI state when the round moves on
    setEditing(false);
  }, [round.id, round.phase]);

  const submitted = round.submittedCount;
  const total = round.expectedCount;
  let phaseLabel = t("phaseVote");
  if (guessing) phaseLabel = t("phaseGuess");
  else if (round.phase === "locked") phaseLabel = t("votingClosedTitle");

  let body: React.ReactNode;
  if (round.phase === "locked") {
    body = (
      <div className="waiting-message">
        <LockKeyhole size={30} />
        <h3>{t("votingClosedTitle")}</h3>
        <p>{t("hostPickingQuiz")}</p>
      </div>
    );
  } else if (!view.memberId) {
    body = (
      <div className="host-round-message">
        <Users size={22} />
        <p>{t("hostOnlyRunning")}</p>
      </div>
    );
  } else if (guessing && round.sittingOut) {
    body = (
      <div className="waiting-message" role="status">
        <Coffee size={30} />
        <h3>{t("sittingOutThisQuiz")}</h3>
      </div>
    );
  } else if (saved && !editing) {
    body = (
      <div className="submitted-card" role="status">
        <span className="submitted-check">
          <Check size={22} />
        </span>
        <div>
          <span>{guessing ? t("myGuess") : t("myVote")}</span>
          <strong>{answerLabel(saved, guessing && round.quizMode === "rank", t)}</strong>
          {!guessing && round.myReason && <p>“{round.myReason}”</p>}
        </div>
        <button className="button secondary small" disabled={busy} onClick={() => setEditing(true)}>
          <Pencil size={14} />
          {t("change")}
        </button>
        <p className="submitted-note">
          {submitted < total
            ? t("waitingForOthers", { count: total - submitted })
            : t("everyoneSubmitted")}
        </p>
      </div>
    );
  } else {
    body = (
      <AnswerForm
        key={`${round.id}-${round.phase}`}
        round={round}
        guessing={guessing}
        busy={busy}
        act={act}
        onDone={() => setEditing(false)}
      />
    );
  }

  return (
    <section className="round-panel">
      <div className={`question-card ${guessing ? "guess-card" : ""}`}>
        <div className="card-top">
          <span>{t("questionNumber", { number: view.roundCount })}</span>
          <span className="pill">{phaseLabel}</span>
        </div>
        <h2>{round.title}</h2>
        {guessing ? (
          <div className="guess-prompt">
            <h3>{quizQuestion(round, round.type, t)}</h3>
          </div>
        ) : (
          <p>
            <EyeOff size={16} />
            {t("hiddenUntilReveal")}
          </p>
        )}
      </div>
      <div className="round-body">
        <div className="response-count">
          <span>
            {guessing ? t("guessesIn") : t("votesIn")} <strong>{submitted}</strong> / {total}
          </span>
        </div>
        <div className="progress-track">
          <i style={{ width: `${(submitted / Math.max(total, 1)) * 100}%` }} />
        </div>
        {body}
      </div>
    </section>
  );
}
