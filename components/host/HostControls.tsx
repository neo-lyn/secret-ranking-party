"use client";
import { useEffect, useRef, useState } from "react";
import { Check, Crown, Shuffle } from "lucide-react";
import type { Act } from "@/hooks/usePartyRoom";
import { LIMITS, type QuestionType, type QuizMode } from "@/lib/party/types";
import type { PartyView, RoundView } from "@/lib/party/view";
import { useI18n } from "../i18n";
import { quizQuestion } from "@/lib/i18n/quiz-text";
import { shouldShowVoterNotice, VoterQuizNotice } from "./VoterQuizNotice";

type QuizSettings = { quizMode: QuizMode; target: number; targetPerson: string };

// 퀴즈 종류 + 대상(등수 또는 사람). 질문 편집과 진행 중 퀴즈 고르기에서 함께 씀
export function QuizFields({
  value,
  questionType,
  people,
  voters = people,
  sitOuts,
  allowLater,
  onChange,
}: {
  value: QuizSettings;
  questionType: QuestionType;
  people: string[];
  voters?: string[];
  // 이름 → 본인 퀴즈에서 쉰 횟수 (본인 퀴즈 대상 목록에 보임)
  sitOuts?: Record<string, number>;
  allowLater: boolean;
  onChange: (value: QuizSettings) => void;
}) {
  const { t } = useI18n();
  const aboutPeople = questionType === "people";
  const sitOutsShown = value.quizMode === "voter" ? sitOuts : undefined;
  let candidates = value.quizMode === "voter" ? voters : people;
  // 본인 퀴즈 대상은 적게 쉰 사람부터
  if (sitOutsShown)
    candidates = [...voters].sort(
      (first, second) => (sitOutsShown[first] ?? 0) - (sitOutsShown[second] ?? 0),
    );

  return (
    <div className="quiz-fields">
      <label>
        {t("quiz")}
        <select
          value={value.quizMode}
          onChange={(event) =>
            onChange({ quizMode: event.target.value as QuizMode, target: 1, targetPerson: "" })
          }
        >
          {allowLater && <option value="later">{t("quizOptionLater")}</option>}
          <option value="answer">
            {aboutPeople ? t("quizOptionPlacePeople") : t("quizOptionPlaceAnswer")}
          </option>
          {aboutPeople && <option value="rank">{t("quizOptionRank")}</option>}
          <option value="voter">
            {aboutPeople ? t("quizOptionVoterPeople") : t("quizOptionVoterAnswer")}
          </option>
        </select>
      </label>
      {value.quizMode === "answer" && (
        <label>
          {t("placeToGuess")}
          <input
            type="number"
            min={1}
            max={LIMITS.maxRank}
            // 지우는 중(0)에는 빈칸으로 보여 다시 입력할 수 있게
            value={value.target || ""}
            onChange={(event) => onChange({ ...value, target: Number(event.target.value) })}
          />
        </label>
      )}
      {(value.quizMode === "rank" || value.quizMode === "voter") && (
        <label>
          {value.quizMode === "voter" ? t("whoseVote") : t("whosePlace")}
          {candidates.length ? (
            <select
              value={value.targetPerson}
              onChange={(event) => onChange({ ...value, targetPerson: event.target.value })}
            >
              <option value="">{t("choose")}</option>
              {candidates.map((name) => (
                <option key={name} value={name}>
                  {sitOutsShown
                    ? `${name} · ${t("sitOutCount", { count: sitOutsShown[name] ?? 0 })}`
                    : name}
                </option>
              ))}
            </select>
          ) : (
            <input
              maxLength={LIMITS.nameLength}
              aria-describedby="target-privacy"
              placeholder={t("nicknameOrLater")}
              value={value.targetPerson}
              onChange={(event) => onChange({ ...value, targetPerson: event.target.value })}
            />
          )}
        </label>
      )}
      {!candidates.length && (value.quizMode === "rank" || value.quizMode === "voter") && (
        <p className="field-note privacy-note" id="target-privacy">
          {t("nicknamePrivacy")}
        </p>
      )}
      {value.quizMode === "later" && <p className="field-note">{t("quizLaterHelp")}</p>}
    </div>
  );
}

// 퀴즈 폼 초기값: 뽑아 둔 퀴즈, 없으면 질문에 정해 둔 퀴즈 ('나중에'는 등수 맞히기로)
function currentQuizSettings(round: RoundView): QuizSettings {
  const draft = round.quizDraft;
  return {
    quizMode: draft?.quizMode ?? (round.quizMode === "later" ? "answer" : round.quizMode),
    target: draft?.target ?? round.target,
    targetPerson: draft?.targetPerson ?? round.targetPerson,
  };
}

// 진행 중 진행자 버튼: 투표 마감 → 퀴즈 고르기 → 정답 공개
export function HostControls({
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
  const draft = round.quizDraft;
  const [confirming, setConfirming] = useState(false);
  const [settings, setSettings] = useState(() => currentQuizSettings(round));

  // 단계가 바뀌거나 새 퀴즈를 뽑으면 폼을 현재 값으로
  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect */
    setConfirming(false);
    setSettings(currentQuizSettings(round));
    /* eslint-enable react-hooks/set-state-in-effect */
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the round, phase or draft changes
  }, [round.id, round.phase, draft?.id]);

  const submitted = round.submittedCount;
  const missing = round.expectedCount - submitted;
  const sitOuts = Object.fromEntries(view.members.map((member) => [member.name, member.sitOuts]));

  // 본인 퀴즈가 TV에 오르면 시작 전에 한 번 알림 (같은 퀴즈에는 다시 안 띄움)
  const voterDraftId = draft?.quizMode === "voter" ? draft.id : null;
  const noticedDraftId = useRef<string | null>(null);
  const [noticeOpen, setNoticeOpen] = useState(false);
  useEffect(() => {
    if (!voterDraftId || noticedDraftId.current === voterDraftId) return;
    noticedDraftId.current = voterDraftId;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage is only readable after mount
    if (shouldShowVoterNotice()) setNoticeOpen(true);
  }, [voterDraftId]);
  const editedSinceDraft =
    !!draft &&
    (settings.quizMode !== draft.quizMode ||
      (draft.quizMode === "answer"
        ? settings.target !== draft.target
        : settings.targetPerson !== draft.targetPerson));
  const needsPerson = settings.quizMode === "rank" || settings.quizMode === "voter";

  async function advance() {
    if (missing > 0 && !confirming) {
      setConfirming(true);
      return;
    }
    const action = round.phase === "vote" ? "lock" : "reveal";
    if (await act({ action, roundId: round.id })) setConfirming(false);
  }

  if (round.phase === "locked") {
    return (
      <section className="host-controls panel">
        <div className="section-heading">
          <h2>
            <Crown size={18} />
            {t("hostControls")}
          </h2>
        </div>
        <p>{t("pickQuizHelp")}</p>
        <button
          type="button"
          className="button secondary wide"
          disabled={busy}
          onClick={() => act({ action: "draftQuiz", roundId: round.id, random: true })}
        >
          <Shuffle size={17} />
          {draft?.random ? t("drawAgain") : t("drawRandom")}
        </button>
        <details className="quiz-manual" open={!draft && round.quizMode !== "later"}>
          <summary>{t("pickMyself")}</summary>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              act({ action: "draftQuiz", roundId: round.id, ...settings });
            }}
          >
            <QuizFields
              value={settings}
              questionType={round.type}
              people={round.options}
              voters={view.members.filter((member) => member.voted).map((member) => member.name)}
              sitOuts={sitOuts}
              allowLater={false}
              onChange={setSettings}
            />
            <button
              className="button secondary wide"
              disabled={busy || (needsPerson && !settings.targetPerson)}
            >
              {t("useThisQuiz")}
            </button>
          </form>
        </details>
        {draft && (
          <div className="quiz-draft-panel" role="status">
            <span>{draft.random ? t("randomQuizOnTv") : t("chosenQuizOnTv")}</span>
            <h3>{quizQuestion(draft, round.type, t)}</h3>
            <button
              className="button primary wide"
              disabled={busy || editedSinceDraft}
              onClick={() => act({ action: "startGuess", roundId: round.id, draftId: draft.id })}
            >
              <Check size={17} />
              {t("startGuessing")}
            </button>
            {editedSinceDraft && <p className="field-note">{t("applyChangesFirst")}</p>}
          </div>
        )}
        <VoterQuizNotice
          name={draft?.targetPerson ?? null}
          open={noticeOpen && !!voterDraftId}
          onClose={() => setNoticeOpen(false)}
        />
      </section>
    );
  }

  const activity = round.phase === "vote" ? t("activityVoting") : t("activityGuessing");
  let advanceLabel = round.phase === "vote" ? t("closeVoting") : t("revealAnswer");
  if (confirming) advanceLabel = t("continueAnyway");
  return (
    <section className="host-controls panel">
      <div className="section-heading">
        <h2>
          <Crown size={18} />
          {t("hostControls")}
        </h2>
      </div>
      <p>
        {missing > 0
          ? t("stillSubmitting", { count: missing, activity })
          : t("allSubmitted", { activity })}
      </p>
      {confirming && (
        <div className="advance-confirm" role="status">
          {t("skipMissing", { count: missing })}
          <button onClick={() => setConfirming(false)} className="quiet-link">
            {t("waitABit")}
          </button>
        </div>
      )}
      <button
        className="button primary wide"
        disabled={busy || (round.phase === "vote" && submitted === 0)}
        onClick={advance}
      >
        {advanceLabel}
      </button>
    </section>
  );
}
