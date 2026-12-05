import { NO_ANSWER, type QuestionType, type QuizMode } from "../party/types";
import type { Translate } from ".";
type Quiz = { quizMode: QuizMode; target: number; targetPerson: string };

// 퀴즈 질문 (예: 2등은 누구?)
export function quizQuestion(quiz: Quiz, type: QuestionType, t: Translate) {
  const aboutPeople = type === "people";
  switch (quiz.quizMode) {
    case "later":
      return t("quizLater");
    case "rank":
      return t("quizRank", { person: quiz.targetPerson });
    case "voter":
      return t(aboutPeople ? "quizVoterPeople" : "quizVoterAnswer", { person: quiz.targetPerson });
    case "answer":
      return t(aboutPeople ? "quizPlacePeople" : "quizPlaceAnswer", { place: quiz.target });
  }
}

// 정답 위 머리말 (예: 2등은)
export function revealHeadline(quiz: Quiz, t: Translate) {
  if (quiz.quizMode === "rank") return t("revealRank", { person: quiz.targetPerson });
  if (quiz.quizMode === "voter") return t("revealVoter", { person: quiz.targetPerson });
  return t("revealPlace", { place: quiz.target });
}

// 질문 목록용 요약 (예: 2등 맞히기)
export function quizSummary(quiz: Quiz, t: Translate) {
  switch (quiz.quizMode) {
    case "later":
      return t("summaryLater");
    case "rank":
      return t("summaryRank", { person: quiz.targetPerson || t("someone") });
    case "voter":
      return t("summaryVoter", { person: quiz.targetPerson || t("someone") });
    case "answer":
      return t("summaryPlace", { place: quiz.target });
  }
}

// 답·추측 표시. '해당 없음' 번역, 등수 추측은 '2등'으로
export function answerLabel(answer: string, isRankQuiz: boolean, t: Translate) {
  if (answer === NO_ANSWER) return t("noOneAtThatPlace");
  if (!isRankQuiz) return answer;
  return answer === "0" ? t("noVotes") : t("placeLabel", { place: Number(answer) });
}

// 공개된 정답 (여러 개면 &로 연결)
export function revealedAnswerText(
  round: { answers: string[] | null; quizMode: QuizMode },
  t: Translate,
) {
  const isRankQuiz = round.quizMode === "rank";
  return (round.answers ?? []).map((answer) => answerLabel(answer, isRankQuiz, t)).join(" & ");
}
