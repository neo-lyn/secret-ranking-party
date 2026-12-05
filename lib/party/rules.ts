import { GameError } from "./errors";
import { LIMITS, NO_ANSWER, type QuizMode, type Question, type Round } from "./types";

// 공백·유니코드 정리 ("우리  모임" = "우리 모임")
// NFKC는 쓰지 않음: ㅋㅋ·ㅠㅠ 같은 낱자를 조합용 자모로 바꿔 깨져 보임
export function cleanText(value: unknown, maxLength: number) {
  if (typeof value !== "string") return "";
  return value.normalize("NFC").trim().replace(/\s+/g, " ").slice(0, maxLength);
}

// 방 비밀번호 정리 (앞뒤 공백만 지우고 대소문자는 구분)
export function cleanPassword(value: unknown) {
  const password = typeof value === "string" ? value.normalize("NFC").trim() : "";
  if (password.length < LIMITS.passwordMin || password.length > LIMITS.passwordMax)
    throw new GameError("passwordLength", { min: LIMITS.passwordMin, max: LIMITS.passwordMax });
  return password;
}

// 코드 입력 정리 (영문·숫자만, 대문자)
export function normalizeCode(value: unknown) {
  return cleanText(value, 40)
    .replace(/[^A-Za-z0-9]/g, "")
    .toUpperCase();
}

type RankedAnswer = { answer: string; votes: number; rank: number };

// 득표순 정렬. 동점은 같은 등수, 다음 등수는 이어서 (1, 1, 2)
export function rankAnswers(round: Round): RankedAnswer[] {
  if (round.result) return round.result.rankings;
  const tally = new Map<string, number>();
  for (const answer of Object.values(round.votes)) tally.set(answer, (tally.get(answer) ?? 0) + 1);

  const sorted = [...tally].sort(
    ([a, votesA], [b, votesB]) => votesB - votesA || a.localeCompare(b),
  );
  let rank = 0;
  return sorted.map(([answer, votes], index) => {
    if (index === 0 || votes !== sorted[index - 1][1]) rank++;
    return { answer, votes, rank };
  });
}

// 점수순으로 정렬된 행에 등수 붙이기 (동점은 같은 등수: 1, 1, 2)
export function withSharedRanks<T extends { score: number }>(rows: T[]) {
  let rank = 0;
  return rows.map((row, index) => {
    if (index === 0 || row.score !== rows[index - 1].score) rank++;
    return { ...row, rank };
  });
}

// 작성자와 제출 순서를 표시하지 않는 공개용 이유
export function publicReasons(round: Round) {
  if (round.result) return round.result.reasons;
  return Object.entries(round.reasons)
    .filter(([, text]) => text)
    .map(([voterId, text]) => ({ answer: round.votes[voterId], text }))
    .sort((a, b) => a.answer.localeCompare(b.answer) || a.text.localeCompare(b.text));
}

export function correctGuesses(round: Round): string[] {
  if (round.result) return round.result.answers;
  if (round.quizMode === "voter") return [round.votes[round.voterId ?? ""] ?? NO_ANSWER];

  const ranking = rankAnswers(round);
  if (round.quizMode === "rank") {
    const rank = ranking.find((ranked) => ranked.answer === round.targetPerson)?.rank ?? 0;
    return [String(rank)];
  }

  const answersAtTarget = ranking
    .filter((ranked) => ranked.rank === round.target)
    .map((ranked) => ranked.answer);
  return answersAtTarget.length ? answersAtTarget : [NO_ANSWER];
}

export function scoreRounds(revealedAnswers: Map<Round, string[]>) {
  const scores: Record<string, number> = {};
  for (const [round, answers] of revealedAnswers) {
    if (!round.scored) continue;
    for (const [memberId, guess] of Object.entries(round.guesses)) {
      if (answers.includes(guess)) scores[memberId] = (scores[memberId] ?? 0) + 1;
    }
  }
  return scores;
}

// 맞히기 선택지. 등수 퀴즈는 '0'이 득표 없음
// 등수 선택지는 실제 최대 등수가 아니라 후보 수까지 (실제 등수로 자르면 공개 전 득표 분포가 드러남)
export function guessChoices(round: Round): string[] {
  if (round.quizMode === "rank") {
    return Array.from({ length: round.options.length + 1 }, (_, rank) => String(rank));
  }
  const answers = [...round.options].sort((a, b) => a.localeCompare(b));
  return round.quizMode === "voter" ? answers : [...answers, NO_ANSWER];
}

export function isValidRank(value: number) {
  return Number.isInteger(value) && value >= 1 && value <= LIMITS.maxRank;
}

const QUIZ_MODES: QuizMode[] = ["answer", "rank", "voter", "later"];

// 외부 입력(폼·CSV·API)을 질문으로 검사·변환
export function parseQuestion(input: unknown): Question {
  if (!input || typeof input !== "object") throw new GameError("invalidQuestion");
  const raw = input as Record<string, unknown>;

  // 길이는 정리한 뒤 잼 (NFD로 들어온 한글은 정리 전에 2~3배 길어 보임)
  if (cleanText(raw.title, Infinity).length > LIMITS.titleLength)
    throw new GameError("questionTooLong", { max: LIMITS.titleLength });
  const title = cleanText(raw.title, LIMITS.titleLength);
  if (!title) throw new GameError("questionRequired");

  const type = raw.type;
  if (type !== "people" && type !== "choice") throw new GameError("invalidQuestionType");

  let options: string[] = [];
  if (type === "choice") {
    const rawOptions = Array.isArray(raw.options) ? raw.options : [];
    const tooLong = rawOptions.some(
      (option) => cleanText(option, Infinity).length > LIMITS.optionLength,
    );
    if (tooLong) throw new GameError("choiceTooLong", { max: LIMITS.optionLength });
    options = [
      ...new Set(rawOptions.map((option) => cleanText(option, LIMITS.optionLength))),
    ].filter(Boolean);
    if (options.length < LIMITS.minChoices || options.length > LIMITS.maxChoices)
      throw new GameError("choiceCount", { min: LIMITS.minChoices, max: LIMITS.maxChoices });
    if (options.includes(NO_ANSWER)) throw new GameError("reservedAnswer");
  }

  const quizMode = QUIZ_MODES.includes(raw.quizMode as QuizMode)
    ? (raw.quizMode as QuizMode)
    : "answer";
  if (quizMode === "rank" && type !== "people") throw new GameError("rankQuizNeedsPeople");

  const target = Number(raw.target ?? 1);
  if (!isValidRank(target)) throw new GameError("invalidRank", { max: LIMITS.maxRank });

  return {
    id: cleanText(raw.id, 50) || crypto.randomUUID(),
    title,
    type,
    options,
    quizMode,
    target,
    targetPerson: cleanText(raw.targetPerson, LIMITS.nameLength),
    reasonRequired: raw.reasonRequired === true,
  };
}
