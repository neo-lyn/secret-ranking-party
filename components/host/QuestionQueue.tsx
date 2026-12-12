"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Download,
  Plus,
  Shuffle,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type { Act } from "@/hooks/usePartyRoom";
import { importQuestions } from "@/lib/csv";
import { content } from "@/lib/i18n/content";
import { GameError } from "@/lib/party/errors";
import { parseQuestion } from "@/lib/party/rules";
import { LIMITS, type Question, type QuestionType } from "@/lib/party/types";
import type { MessageKey } from "@/lib/i18n";
import type { PartyView } from "@/lib/party/view";
import { useI18n } from "../i18n";
import { quizSummary } from "@/lib/i18n/quiz-text";
import { QuizFields } from "./HostControls";
import { shouldShowVoterNotice, VoterQuizNotice } from "./VoterQuizNotice";

const SAVE_DELAY = 500;

export type QueueStartBlock = "finishQuestionEdit" | "queueSaveFailed" | "savingQuestions" | null;

const TYPE_LABELS: Record<QuestionType, MessageKey> = {
  people: "typePeople",
  choice: "typeChoice",
};

function blankQuestion(): Question {
  return {
    id: crypto.randomUUID(),
    title: "",
    type: "people",
    options: [],
    quizMode: "later",
    target: 1,
    targetPerson: "",
    reasonRequired: false,
  };
}

function QuestionForm({
  initial,
  isNew,
  people,
  sitOuts,
  onSave,
  onCancel,
}: {
  initial: Question;
  isNew: boolean;
  people: string[];
  sitOuts: Record<string, number>;
  onSave: (question: Question) => void;
  onCancel: () => void;
}) {
  const { t, errorText } = useI18n();
  const [question, setQuestion] = useState(initial);
  const [choicesText, setChoicesText] = useState(initial.options.join("\n"));
  const [error, setError] = useState<unknown>(null);
  const [noticeOpen, setNoticeOpen] = useState(false);

  function save(event: React.FormEvent) {
    event.preventDefault();
    try {
      onSave(parseQuestion({ ...question, options: choicesText.split("\n") }));
    } catch (failure) {
      setError(failure);
    }
  }

  function changeType(type: QuestionType) {
    // 'X는 몇 등?' 퀴즈는 참가자 질문에만
    const quizMode =
      question.quizMode === "rank" && type !== "people" ? "later" : question.quizMode;
    setQuestion({ ...question, type, quizMode });
  }

  return (
    <form className="queue-question-form" onSubmit={save}>
      <div className="section-heading">
        <h3>{isNew ? t("newQuestion") : t("editQuestion")}</h3>
        <button type="button" className="icon-button" aria-label={t("close")} onClick={onCancel}>
          <X size={18} />
        </button>
      </div>
      <label htmlFor="question-title">{t("question")}</label>
      <textarea
        id="question-title"
        aria-describedby="question-privacy"
        rows={2}
        maxLength={LIMITS.titleLength}
        value={question.title}
        onChange={(event) => setQuestion({ ...question, title: event.target.value })}
        placeholder={t("questionPlaceholder")}
        autoFocus
        required
      />
      <p className="field-note privacy-note" id="question-privacy">
        {t("questionPrivacy")}
      </p>
      <label htmlFor="question-type">{t("answerType")}</label>
      <select
        id="question-type"
        value={question.type}
        onChange={(event) => changeType(event.target.value as QuestionType)}
      >
        <option value="people">{t("typePeopleLong")}</option>
        <option value="choice">{t("typeChoice")}</option>
      </select>
      {question.type === "choice" && (
        <>
          <label htmlFor="question-choices">{t("choicesOnePerLine")}</label>
          <textarea
            id="question-choices"
            aria-describedby="question-privacy"
            rows={4}
            maxLength={1000}
            value={choicesText}
            onChange={(event) => setChoicesText(event.target.value)}
            placeholder={t("choicesPlaceholder")}
            required
          />
        </>
      )}
      <QuizFields
        value={question}
        questionType={question.type}
        people={people}
        sitOuts={sitOuts}
        allowLater
        onChange={(quiz) => {
          // 본인 퀴즈로 바꾸는 순간 알림 (대상이 아직 없어 일반 문구)
          if (quiz.quizMode === "voter" && question.quizMode !== "voter")
            setNoticeOpen(shouldShowVoterNotice());
          setQuestion({ ...question, ...quiz });
        }}
      />
      <VoterQuizNotice name={null} open={noticeOpen} onClose={() => setNoticeOpen(false)} />
      <label className="checkbox-label">
        <input
          type="checkbox"
          checked={question.reasonRequired}
          onChange={(event) => setQuestion({ ...question, reasonRequired: event.target.checked })}
        />
        {t("requireReason")}
      </label>
      {!!error && (
        <p role="alert" className="inline-error">
          {errorText(error)}
        </p>
      )}
      <button className="button primary wide">{isNew ? t("addToList") : t("saveChanges")}</button>
    </form>
  );
}

function SuggestedQuestions({
  current,
  onAdd,
}: {
  current: Question[];
  onAdd: (questions: Question[]) => void;
}) {
  const { t, locale } = useI18n();
  const used = new Set(current.map((question) => question.title));
  const available = content[locale].suggestedQuestions.filter(
    (suggested) => !used.has(suggested.title),
  );
  if (!available.length) return null;

  const toQuestion = (suggestion: (typeof available)[number]) =>
    parseQuestion({ ...blankQuestion(), ...suggestion });
  const addRandomFive = () => {
    const shuffled = [...available].sort(() => Math.random() - 0.5);
    onAdd(shuffled.slice(0, 5).map(toQuestion));
  };

  return (
    <div className="preset-picker">
      <div className="preset-heading">
        <strong>
          <Sparkles size={16} />
          {t("suggestedQuestions")}
        </strong>
        <button type="button" className="quiet-link" onClick={addRandomFive}>
          <Shuffle size={14} />
          {t("addFiveRandom")}
        </button>
      </div>
      <div className="preset-chips">
        {available.map((suggestion) => (
          <button
            type="button"
            key={suggestion.title}
            onClick={() => onAdd([toQuestion(suggestion)])}
          >
            <Plus size={14} aria-hidden="true" />
            <span>
              {suggestion.title}
              {suggestion.type === "choice" && (
                <small className="preset-options">{suggestion.options.join(" · ")}</small>
              )}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

// 진행자의 다음 질문 목록. 고치면 잠시 뒤 자동 저장
// 우리 저장마다 revision이 1씩 오르므로, 다르면 다른 화면이 고친 것 → 멈추고 진행자가 고르게 함
export function QuestionQueue({
  view,
  busy,
  act,
  onStartBlockChange,
}: {
  view: PartyView;
  busy: boolean;
  act: Act;
  onStartBlockChange: (reason: QueueStartBlock) => void;
}) {
  const { t, locale, errorText } = useI18n();
  const [questions, setQuestions] = useState<Question[]>(view.queue ?? []);
  const [baseRevision, setBaseRevision] = useState(view.queueRevision);
  const [unsaved, setUnsaved] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [editing, setEditing] = useState<{ question: Question; isNew: boolean } | null>(null);
  const [importError, setImportError] = useState<unknown>(null);
  const [importNote, setImportNote] = useState("");
  const [replaceOnImport, setReplaceOnImport] = useState(false);
  const editCount = useRef(0);
  const importVersion = useRef(0);
  // 파일을 읽는 사이 기준 목록이나 편집 대상이 바뀌면 덮어쓰지 않는다.
  useLayoutEffect(() => {
    importVersion.current++;
  }, [baseRevision, editing]);
  // act는 렌더마다 바뀌어서 ref로 읽음 (저장 타이머가 다시 시작되지 않게)
  const actRef = useRef(act);
  useEffect(() => {
    actRef.current = act;
  });

  useEffect(() => {
    // 폼을 연 시점의 목록과 버전을 함께 유지해 옛 초안으로 새 대상을 덮지 않게 함
    if (unsaved || editing) return;
    /* eslint-disable react-hooks/set-state-in-effect -- follow the server while nothing is pending */
    setQuestions(view.queue ?? []);
    setBaseRevision(view.queueRevision);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [view.queue, view.queueRevision, unsaved, editing]);

  let startBlock: QueueStartBlock = null;
  if (editing) startBlock = "finishQuestionEdit";
  else if (saveFailed) startBlock = "queueSaveFailed";
  else if (unsaved || baseRevision !== view.queueRevision) startBlock = "savingQuestions";
  // 현재 목록과 시작 버튼을 같은 화면 갱신에서 맞춘다.
  useLayoutEffect(() => onStartBlockChange(startBlock), [startBlock, onStartBlockChange]);

  useEffect(() => {
    if (!unsaved || busy || saveFailed) return;
    const timer = setTimeout(async () => {
      const editsAtSave = editCount.current;
      const saved = await actRef.current({
        action: "saveQueue",
        questions,
        queueRevision: baseRevision,
      });
      if (!saved) return setSaveFailed(true);
      setBaseRevision((revision) => revision + 1);
      if (editsAtSave === editCount.current) setUnsaved(false);
    }, SAVE_DELAY);
    return () => clearTimeout(timer);
  }, [unsaved, busy, saveFailed, questions, baseRevision]);

  function update(next: Question[]) {
    if (next.length > LIMITS.queue) {
      setImportError(new GameError("queueTooLong", { max: LIMITS.queue }));
      return false;
    }
    editCount.current++;
    importVersion.current++;
    setQuestions(next);
    setUnsaved(true);
    setImportError(null);
    setImportNote("");
    return true;
  }

  function discardMyChanges() {
    setQuestions(view.queue ?? []);
    setBaseRevision(view.queueRevision);
    setUnsaved(false);
    setSaveFailed(false);
    setEditing(null);
  }

  function move(index: number, by: number) {
    const next = [...questions];
    [next[index], next[index + by]] = [next[index + by], next[index]];
    update(next);
  }

  async function importFile(file: File) {
    const version = ++importVersion.current;
    setImportError(null);
    setImportNote("");
    try {
      if (!file.name.toLowerCase().endsWith(".csv")) throw new GameError("csvOnly");
      if (file.size > 100_000) throw new GameError("fileTooLarge");
      let text: string;
      try {
        text = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
      } catch {
        throw new GameError("csvNotUtf8");
      }
      if (version !== importVersion.current) throw new GameError("importListChanged");
      const imported = importQuestions(text);
      const next = replaceOnImport ? imported : [...questions, ...imported];
      if (update(next))
        setImportNote(t("importedQuestions", { file: file.name, count: imported.length }));
    } catch (failure) {
      setImportError(failure);
    }
  }

  let status: string | null = null;
  if (!saveFailed && unsaved) status = t("saving");
  else if (!saveFailed && questions.length) status = t("savedAutomatically");

  return (
    <section className="queue-editor panel">
      <div className="section-heading">
        <h2>{t("questionList")}</h2>
        <span>
          {t("questionCount", { count: questions.length })}
          {status && <span className="save-status"> · {status}</span>}
        </span>
      </div>
      <p className="field-note">{t("questionListHelp")}</p>

      {saveFailed && (
        <p className="inline-error" role="alert">
          {t("queueSaveFailed")}
          <button className="quiet-link" onClick={() => setSaveFailed(false)}>
            {t("tryAgain")}
          </button>
          <button className="quiet-link" onClick={discardMyChanges}>
            {t("discardMyChanges")}
          </button>
        </p>
      )}

      {questions.length > 0 && (
        <ol className="queue-list">
          {questions.map((question, index) => (
            <li key={question.id}>
              <span className="queue-number">{index + 1}</span>
              <button
                className="queue-item-content"
                disabled={!!editing}
                onClick={() => setEditing({ question, isNew: false })}
                aria-label={t("editQuestionNumber", { number: index + 1, title: question.title })}
              >
                <strong>{question.title}</strong>
                <span>
                  {t(TYPE_LABELS[question.type])}
                  {" · "}
                  {quizSummary(question, t)}
                  {question.reasonRequired && ` · ${t("reasonRequiredShort")}`}
                </span>
              </button>
              <div className="queue-item-actions">
                <button
                  className="icon-button"
                  aria-label={t("moveUp")}
                  disabled={index === 0}
                  onClick={() => move(index, -1)}
                >
                  <ArrowUp size={15} />
                </button>
                <button
                  className="icon-button"
                  aria-label={t("moveDown")}
                  disabled={index === questions.length - 1}
                  onClick={() => move(index, 1)}
                >
                  <ArrowDown size={15} />
                </button>
                <button
                  className="icon-button"
                  aria-label={t("deleteQuestion")}
                  disabled={editing?.question.id === question.id}
                  onClick={() => update(questions.filter((other) => other.id !== question.id))}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </li>
          ))}
        </ol>
      )}

      {editing ? (
        <QuestionForm
          key={editing.question.id}
          initial={editing.question}
          isNew={editing.isNew}
          people={view.members.map((member) => member.name)}
          sitOuts={Object.fromEntries(view.members.map((member) => [member.name, member.sitOuts]))}
          onCancel={() => setEditing(null)}
          onSave={(question) => {
            const next = editing.isNew
              ? [...questions, question]
              : questions.map((other) => (other.id === question.id ? question : other));
            if (update(next)) setEditing(null);
          }}
        />
      ) : (
        <button
          className="button secondary wide add-question"
          onClick={() => setEditing({ question: blankQuestion(), isNew: true })}
        >
          <Plus size={16} />
          {t("writeQuestion")}
        </button>
      )}

      <SuggestedQuestions current={questions} onAdd={(added) => update([...questions, ...added])} />

      <details className="import-details">
        <summary>
          <Upload size={16} />
          {t("importCsv")}
        </summary>
        <p className="field-note">{t("importCsvHelp")}</p>
        <p className="field-note privacy-note" id="csv-privacy">
          {t("questionPrivacy")}
        </p>
        <a href={`/api/template?lang=${locale}`} download className="button secondary small">
          <Download size={15} />
          {t("downloadTemplate")}
        </a>
        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={replaceOnImport}
            onChange={(event) => setReplaceOnImport(event.target.checked)}
          />
          {t("replaceCurrentList")}
        </label>
        <label htmlFor="question-file">{t("csvFileLimits", { max: LIMITS.queue })}</label>
        <input
          id="question-file"
          aria-describedby="csv-privacy"
          type="file"
          accept=".csv,text/csv"
          disabled={busy || !!editing}
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) importFile(file);
            event.target.value = "";
          }}
        />
      </details>

      {!!importError && (
        <p role="alert" className="inline-error">
          {errorText(importError)}
        </p>
      )}
      {importNote && (
        <p role="status" className="queue-notice">
          {importNote}
        </p>
      )}
    </section>
  );
}
