import { GameError } from "./errors";
import { isValidRank, rankAnswers } from "./rules";
import { LIMITS, type ChosenQuizMode, type Party, type QuizDraft, type Round } from "./types";

export type QuizChoice = { quizMode?: unknown; target?: unknown; targetPerson?: unknown };

function votedMembers(party: Party, round: Round) {
  return party.members.filter((member) => Object.hasOwn(round.votes, member.id));
}

// 진행자가 고른 퀴즈 검사
export function draftQuiz(party: Party, round: Round, choice: QuizChoice): QuizDraft {
  const quizMode = choice.quizMode ?? round.quizMode;
  if (quizMode !== "answer" && quizMode !== "rank" && quizMode !== "voter")
    throw new GameError("quizModeRequired");

  const target = Number(choice.target ?? round.target);
  if (!isValidRank(target)) throw new GameError("invalidRank", { max: LIMITS.maxRank });

  const person = String(choice.targetPerson ?? round.targetPerson ?? "");
  let voterId: string | undefined;
  if (quizMode === "rank" && (round.type !== "people" || !round.options.includes(person)))
    throw new GameError("rankTargetRequired");
  if (quizMode === "voter") {
    voterId = votedMembers(party, round).find((member) => member.name === person)?.id;
    if (!voterId) throw new GameError("voterTargetRequired");
  }

  return {
    id: crypto.randomUUID(),
    quizMode,
    target,
    targetPerson: quizMode === "answer" ? "" : person,
    voterId,
    random: false,
  };
}

// 본인 퀴즈에서 쉰 횟수 (memberId → 맞히기가 시작된 질문 수)
export function sitOutCounts(party: Party): Map<string, number> {
  const counts = new Map<string, number>();
  for (const round of party.rounds) {
    const started = round.phase === "guess" || round.phase === "reveal";
    if (round.quizMode !== "voter" || !started || !round.voterId) continue;
    counts.set(round.voterId, (counts.get(round.voterId) ?? 0) + 1);
  }
  return counts;
}

function pickRandom<T>(values: T[]): T {
  return values[crypto.getRandomValues(new Uint32Array(1))[0] % values.length];
}

// 투표한 사람 중 본인 퀴즈에서 가장 적게 쉰 사람들
function leastSatOut(party: Party, round: Round) {
  const counts = sitOutCounts(party);
  const voters = votedMembers(party, round).map((member) => ({
    name: member.name,
    sitOuts: counts.get(member.id) ?? 0,
  }));
  const fewest = Math.min(...voters.map((voter) => voter.sitOuts));
  return voters.filter((voter) => voter.sitOuts === fewest).map((voter) => voter.name);
}

// 랜덤 퀴즈 뽑기. 본인 퀴즈는 적게 쉰 사람 중에서, 최근에 뽑힌 사람은 가능하면 피함
export function drawRandomQuiz(party: Party, round: Round): QuizDraft {
  const voters = leastSatOut(party, round);
  const modes: ChosenQuizMode[] = ["answer"];
  if (round.type === "people") modes.push("rank");
  if (voters.length) modes.push("voter");
  const quizMode = pickRandom(modes);

  if (quizMode === "answer") {
    const ranks = [...new Set(rankAnswers(round).map((ranked) => ranked.rank))];
    const target = ranks.length ? pickRandom(ranks) : 1;
    return { ...draftQuiz(party, round, { quizMode, target }), random: true };
  }

  const candidates = quizMode === "rank" ? round.options : voters;
  const recent = party.recentRandomPeople;
  const notRecent = candidates.filter((name) => !recent.slice(-4).includes(name));
  const notLast = candidates.filter((name) => name !== recent.at(-1));
  let pool = candidates;
  if (notLast.length) pool = notLast;
  if (notRecent.length) pool = notRecent;
  const person = pickRandom(pool);
  party.recentRandomPeople = [...recent, person].slice(-8);
  return { ...draftQuiz(party, round, { quizMode, targetPerson: person }), random: true };
}
