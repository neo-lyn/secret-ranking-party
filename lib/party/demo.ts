import { content } from "../i18n/content";
import type { Locale } from "../i18n";
import { applyAction, createParty, currentRound } from "./actions";
import { correctGuesses, guessChoices, parseQuestion } from "./rules";
import type { Actor, Party } from "./types";

// 체험 모드. 서버와 같은 applyAction을 브라우저 안에서 실행
// 가상 참가자 7명, 마지막이 '나'이자 진행자

export const DEMO_STAGES = [
  "lobby",
  "vote",
  "locked",
  "guess",
  "reveal",
  "finished",
  "history",
] as const;
export type DemoStage = (typeof DEMO_STAGES)[number];

export const DEMO_ME = "demo-6";
export const demoHost = { role: "host", memberId: DEMO_ME } satisfies Actor;

// 가상 참가자별 투표 대상 (참가자 번호). '나'(6)는 직접 투표
const SIMULATED_VOTES = [1, 0, 0, 1, 0, 2];

function demoParty(locale: Locale): Party {
  const { samplePeople, demo } = content[locale];
  const party = createParty(demo.partyName, "", "");
  party.members = samplePeople.map((name, index) => ({
    id: `demo-${index}`,
    name,
    tokenHash: "",
    sessionHashes: [],
  }));
  party.hostMemberId = DEMO_ME;
  party.queue = demo.questions.map((question) => parseQuestion({ ...question, quizMode: "later" }));
  return party;
}

// 가상 투표 채우기. some이면 3명까지만 (진행 중 화면용)
// 실제 참가자처럼 applyAction으로 내서 이유 필수·선택지 검사를 그대로 받음
export function addSimulatedVotes(party: Party, locale: Locale, some = false) {
  const round = currentRound(party);
  if (!round || round.phase !== "vote") return;
  const { reasons, anyReason } = content[locale].demo;
  const votes = some ? SIMULATED_VOTES.slice(0, 3) : SIMULATED_VOTES;
  votes.forEach((choice, voter) => {
    const memberId = `demo-${voter}`;
    // 내보낸 가상 참가자는 투표하지 않음
    if (!party.members.some((member) => member.id === memberId)) return;
    const answer = round.options[choice % round.options.length];
    // 예시 이유는 사람에 대한 것이라 참가자 질문에만 (같은 답에는 한 명만)
    let reason = "";
    if (round.type === "people" && votes.indexOf(choice) === voter) reason = reasons[choice];
    else if (round.reasonRequired) reason = anyReason;
    const actor: Actor = { role: "member", memberId };
    applyAction(party, actor, { action: "vote", roundId: round.id, answer, reason });
  });
}

// 가상 맞히기: 한 명 걸러 정답 (본인 퀴즈의 대상은 쉼)
export function addSimulatedGuesses(party: Party) {
  const round = currentRound(party);
  if (!round || round.phase !== "guess") return;
  const right = correctGuesses(round)[0];
  const wrong = guessChoices(round).find((choice) => choice !== right) ?? right;
  party.members.forEach((member, index) => {
    if (member.id === DEMO_ME || member.id === round.voterId) return;
    const answer = index % 2 === 0 ? right : wrong;
    applyAction(
      party,
      { role: "member", memberId: member.id },
      {
        action: "guess",
        roundId: round.id,
        answer,
      },
    );
  });
}

// 원하는 단계까지 차례로 진행해 체험 파티 만들기
export function demoAtStage(stage: DemoStage, locale: Locale): Party {
  const party = demoParty(locale);
  if (stage === "lobby") return party;

  applyAction(party, demoHost, { action: "startNext", queueRevision: party.queueRevision });
  if (stage === "vote") return party;

  addSimulatedVotes(party, locale);
  const roundId = currentRound(party)!.id;
  applyAction(party, demoHost, { action: "lock", roundId });
  if (stage === "locked") return party;

  applyAction(party, demoHost, { action: "startGuess", roundId, quizMode: "answer", target: 2 });
  if (stage === "guess") return party;

  addSimulatedGuesses(party);
  applyAction(party, demoHost, { action: "reveal", roundId });
  if (stage === "reveal") return party;

  applyAction(party, demoHost, { action: "end" });
  return party;
}
