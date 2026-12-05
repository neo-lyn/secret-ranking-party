import { GameError } from "./errors";
import { draftQuiz, drawRandomQuiz, type QuizChoice } from "./quiz";
import {
  cleanText,
  correctGuesses,
  guessChoices,
  parseQuestion,
  publicReasons,
  rankAnswers,
  scoreRounds,
} from "./rules";
import {
  HOST_ELECTION_LIFETIME,
  LIMITS,
  NO_ANSWER,
  type Actor,
  type HostElection,
  type Member,
  type Party,
  type Question,
  type Round,
} from "./types";

// 파티 안에서 할 수 있는 행동 (입장 자체는 서버가 처리)
export type PartyAction =
  | { action: "vote"; roundId: string; answer: string; reason?: string }
  | { action: "guess"; roundId: string; answer: string }
  | { action: "saveQueue"; questions: Question[]; queueRevision: number }
  | { action: "startNext"; queueRevision: number }
  | { action: "lock"; roundId: string }
  | ({ action: "draftQuiz"; roundId: string; random?: boolean } & QuizChoice)
  | ({ action: "startGuess"; roundId: string; draftId?: string } & QuizChoice)
  | { action: "reveal"; roundId: string }
  | { action: "kick"; memberId: string }
  | { action: "rename"; name: string }
  | { action: "handOverHost"; memberId: string }
  | { action: "proposeHost"; candidateId: string }
  | { action: "approveHost"; electionId: string }
  | { action: "cancelHostElection"; electionId: string }
  | { action: "end" };

const HOST_ACTIONS = new Set([
  "saveQueue",
  "startNext",
  "lock",
  "draftQuiz",
  "startGuess",
  "reveal",
  "kick",
  "handOverHost",
  "end",
]);

export function createParty(name: string, hostTokenHash: string, tvKey: string): Party {
  return {
    name,
    hostTokenHash,
    tvKey,
    members: [],
    rounds: [],
    queue: [],
    queueRevision: 0,
    ended: false,
    hostSessionHashes: [],
    recentRandomPeople: [],
    kicked: [],
  };
}

export function currentRound(party: Party): Round | undefined {
  return party.rounds.at(-1);
}

// 참가자 추가. 투표 도중에는 못 들어옴
export function addMember(
  party: Party,
  input: { name: unknown; tokenHash: string; recoveryHash?: string },
): Member {
  const round = currentRound(party);
  if (round && round.phase !== "reveal") throw new GameError("joinDuringRound");

  const name = cleanNickname(party, input.name);
  if (party.members.length >= LIMITS.members)
    throw new GameError("partyFull", { max: LIMITS.members });

  const member: Member = {
    id: crypto.randomUUID(),
    name,
    tokenHash: input.tokenHash,
    recoveryHash: input.recoveryHash,
    sessionHashes: [],
  };
  party.members.push(member);
  return member;
}

// 새 닉네임 검사 (입장·이름 바꾸기 공통). 강퇴된 사람 이름도 다시 못 씀
function cleanNickname(party: Party, nameInput: unknown) {
  const name = cleanText(nameInput, LIMITS.nameLength);
  if (!name) throw new GameError("nicknameRequired");
  if (name === NO_ANSWER) throw new GameError("nicknameReserved");
  const taken = [...party.members, ...party.kicked].some((person) => person.name === name);
  if (taken) throw new GameError("nicknameTaken");
  return name;
}

// 이름 바꾸기 (첫 질문 전이나 질문 사이에만). 이 파티 안의 옛 이름도 모두 새 이름으로
// 등수 퀴즈의 예상값은 등수라 그대로 둠
function renameMember(party: Party, memberId: string, nameInput: unknown) {
  const round = currentRound(party);
  if (round && round.phase !== "reveal") throw new GameError("renameDuringRound");
  const member = party.members.find((candidate) => candidate.id === memberId)!;
  const oldName = member.name;
  if (cleanText(nameInput, LIMITS.nameLength) === oldName) return;
  const newName = cleanNickname(party, nameInput);
  member.name = newName;

  const swap = (value: string) => (value === oldName ? newName : value);
  const swapValues = (record: Record<string, string>) => {
    for (const key of Object.keys(record)) record[key] = swap(record[key]);
  };
  for (const past of party.rounds) {
    past.targetPerson = swap(past.targetPerson);
    if (past.quizDraft) past.quizDraft.targetPerson = swap(past.quizDraft.targetPerson);
    if (past.type !== "people") continue;
    past.options = past.options.map(swap);
    swapValues(past.votes);
    if (past.quizMode !== "rank") swapValues(past.guesses);
  }
  const targetedQuestions = party.queue.filter((question) => question.targetPerson === oldName);
  for (const question of targetedQuestions) question.targetPerson = newName;
  if (targetedQuestions.length) party.queueRevision++;
  party.recentRandomPeople = party.recentRandomPeople.map(swap);
}

// 파티 종료. 진행 중인 질문은 지금까지의 표로 공개 (맞히기 시작 전이면 점수 없음)
function endParty(party: Party) {
  const round = currentRound(party);
  if (round && round.phase !== "reveal") {
    round.scored = round.phase === "guess";
    round.closedEarly = true;
    round.phase = "reveal";
  }
  const answers = new Map(party.rounds.map((past) => [past, correctGuesses(past)]));
  party.finalScores = scoreRounds(answers);
  for (const [past, correct] of answers) {
    past.result = {
      rankings: rankAnswers(past),
      answers: correct,
      reasons: publicReasons(past),
      voteCount: Object.keys(past.votes).length,
      guessCount: Object.keys(past.guesses).length,
    };
    past.votes = {};
    past.guesses = {};
    past.reasons = {};
    delete past.quizDraft;
    delete past.voterId;
  }
  party.unplayedCount = party.queue.length;
  party.queue = [];
  party.recentRandomPeople = [];
  for (const removed of party.kicked) removed.name = "";
  delete party.hostElection;
  delete party.passwordHash;
  party.ended = true;
  party.finishedAt = Date.now();
}

function requireCurrentRound(party: Party, roundId: unknown): Round {
  const round = currentRound(party);
  if (!round || round.id !== roundId) throw new GameError("roundChanged");
  return round;
}

function startNextQuestion(party: Party, queueRevision: unknown) {
  const round = currentRound(party);
  if (round && round.phase !== "reveal") throw new GameError("finishRoundFirst");
  if (party.rounds.length >= LIMITS.rounds)
    throw new GameError("roundLimit", { max: LIMITS.rounds });
  if (party.members.length < 2) throw new GameError("needTwoPlayers");
  if (Number(queueRevision) !== party.queueRevision) throw new GameError("queueChanged", {}, 409);

  const question = party.queue.shift();
  if (!question) throw new GameError("queueEmpty");
  party.queueRevision++;
  party.rounds.push({
    ...question,
    id: crypto.randomUUID(),
    options:
      question.type === "people" ? party.members.map((member) => member.name) : question.options,
    phase: "vote",
    votes: {},
    guesses: {},
    reasons: {},
    scored: true,
    closedEarly: false,
  });
}

function saveQueue(party: Party, questions: unknown, queueRevision: unknown) {
  if (Number(queueRevision) !== party.queueRevision) throw new GameError("queueChanged", {}, 409);
  if (!Array.isArray(questions) || questions.length > LIMITS.queue)
    throw new GameError("queueTooLong", { max: LIMITS.queue });
  const queue = questions.map(parseQuestion);
  if (new Set(queue.map((question) => question.id)).size !== queue.length)
    throw new GameError("duplicateQuestion");
  party.queue = queue;
  party.queueRevision++;
}

function castVote(round: Round, memberId: string, answerInput: unknown, reasonInput: unknown) {
  if (round.phase !== "vote") throw new GameError("votingClosed");
  const answer = cleanText(answerInput, LIMITS.answerLength);
  if (!answer) throw new GameError("answerRequired");
  if (answer === NO_ANSWER) throw new GameError("reservedAnswer");
  if (!round.options.includes(answer)) throw new GameError("pickAChoice");
  const reason = cleanText(reasonInput, LIMITS.reasonLength);
  if (round.reasonRequired && !reason) throw new GameError("reasonRequired");
  round.votes[memberId] = answer;
  round.reasons[memberId] = reason;
}

function submitGuess(round: Round, memberId: string, answerInput: unknown) {
  if (round.phase !== "guess") throw new GameError("notGuessing");
  // 본인 퀴즈의 대상은 답을 알아서 쉼
  if (round.quizMode === "voter" && round.voterId === memberId) throw new GameError("voterSitsOut");
  const answer = cleanText(answerInput, LIMITS.answerLength);
  if (!guessChoices(round).includes(answer)) throw new GameError("pickAChoice");
  round.guesses[memberId] = answer;
}

// 강퇴: 목록에서 빼고 해시를 강퇴 목록으로 옮김. 이미 나간 사람이면 그대로
function kickMember(party: Party, actor: Actor, memberId: unknown) {
  if (memberId === actor.memberId) throw new GameError("cannotKickSelf");
  const member = party.members.find((candidate) => candidate.id === memberId);
  if (!member) return;
  party.members = party.members.filter((candidate) => candidate !== member);
  party.kicked.push({
    name: member.name,
    tokenHashes: [member.tokenHash, ...member.sessionHashes],
  });
  // 진행자 바꾸기: 찬성은 빼고, 후보나 제안한 사람이면 제안을 없앰
  const election = party.hostElection;
  if (election) {
    election.approvals = election.approvals.filter((id) => id !== member.id);
    if (election.candidateId === member.id || election.proposerId === member.id)
      delete party.hostElection;
  }

  // 공개된 질문은 그대로. 진행 중이면 낸 것을 지움 (선택지는 그대로)
  const round = currentRound(party);
  if (!round || round.phase === "reveal") return;
  // 본인 퀴즈의 대상이면 정답이 되는 표는 남김 (voterId는 맞히기 시작 때 정해짐)
  if (round.voterId !== member.id) delete round.votes[member.id];
  delete round.guesses[member.id];
  delete round.reasons[member.id];
  if (round.quizDraft?.voterId === member.id) delete round.quizDraft;
}

// 진행 권한을 참가자에게 넘김. 예전 진행자의 진행 권한은 모두 무효
// 함께 참여한 예전 진행자는 쓰던 브라우저·세션·개인 코드로 참가자로 남음
function transferHost(party: Party, memberId: unknown) {
  const candidate = party.members.find((member) => member.id === memberId);
  if (!candidate) throw new GameError("pickAMember");
  if (candidate.id === party.hostMemberId) throw new GameError("alreadyHost");
  const previous = party.members.find((member) => member.id === party.hostMemberId);
  if (previous) {
    previous.sessionHashes = [
      ...new Set([...previous.sessionHashes, ...party.hostSessionHashes]),
    ].slice(-LIMITS.sessions);
    previous.recoveryHash = party.hostRecoveryHash ?? previous.recoveryHash;
  }
  party.hostTokenHash = candidate.tokenHash;
  party.hostSessionHashes = candidate.sessionHashes.slice(-LIMITS.sessions);
  party.hostRecoveryHash = candidate.recoveryHash;
  party.hostMemberId = candidate.id;
  delete party.hostElection;
}

// 열려 있는 제안 (10분 지난 제안은 지움)
function openElection(party: Party, now: number): HostElection | undefined {
  const election = party.hostElection;
  if (election && now - election.openedAt >= HOST_ELECTION_LIFETIME) delete party.hostElection;
  return party.hostElection;
}

// 찬성이 제안 때 참가자 수의 절반을 넘으면 바로 바꿈
function transferIfMajority(party: Party, election: HostElection) {
  if (election.approvals.length > election.electorate.length / 2)
    transferHost(party, election.candidateId);
}

function requireElection(party: Party, electionId: unknown) {
  const election = openElection(party, Date.now());
  if (!election || election.id !== electionId) throw new GameError("electionClosed");
  return election;
}

// 행동 하나를 파티에 적용. API와 체험 모드가 함께 씀
// 요청 본문이 그대로 올 수 있어 모든 값을 여기서 검사
export function applyAction(party: Party, actor: Actor, input: PartyAction) {
  if (party.ended) throw new GameError("partyEnded");
  if (HOST_ACTIONS.has(input.action) && actor.role !== "host")
    throw new GameError("hostOnly", {}, 403);

  switch (input.action) {
    case "vote":
    case "guess": {
      if (!actor.memberId) throw new GameError("joinFirst");
      const round = requireCurrentRound(party, input.roundId);
      if (input.action === "vote") castVote(round, actor.memberId, input.answer, input.reason);
      else submitGuess(round, actor.memberId, input.answer);
      return;
    }
    case "saveQueue":
      return saveQueue(party, input.questions, input.queueRevision);
    case "startNext":
      return startNextQuestion(party, input.queueRevision);
    case "lock": {
      const round = requireCurrentRound(party, input.roundId);
      if (round.phase !== "vote") throw new GameError("alreadyClosed");
      if (!Object.keys(round.votes).length) throw new GameError("needOneVote");
      round.phase = "locked";
      return;
    }
    case "draftQuiz": {
      const round = requireCurrentRound(party, input.roundId);
      if (round.phase !== "locked") throw new GameError("closeVotingFirst");
      round.quizDraft =
        input.random === true ? drawRandomQuiz(party, round) : draftQuiz(party, round, input);
      return;
    }
    case "startGuess": {
      const round = requireCurrentRound(party, input.roundId);
      if (round.phase !== "locked") throw new GameError("closeVotingFirst");
      if (input.draftId && input.draftId !== round.quizDraft?.id)
        throw new GameError("quizChanged", {}, 409);
      const quiz = input.draftId ? round.quizDraft! : draftQuiz(party, round, input);
      round.quizMode = quiz.quizMode;
      round.target = quiz.target;
      round.targetPerson = quiz.targetPerson;
      round.voterId = quiz.voterId;
      round.phase = "guess";
      return;
    }
    case "reveal": {
      const round = requireCurrentRound(party, input.roundId);
      if (round.phase !== "guess") throw new GameError("startGuessingFirst");
      // 마지막 질문이어도 바로 끝내지 않음: TV에 정답 공개를 보여 준 뒤 진행자가 끝냄
      round.phase = "reveal";
      return;
    }
    case "rename":
      if (!actor.memberId) throw new GameError("joinFirst");
      return renameMember(party, actor.memberId, input.name);
    case "kick":
      return kickMember(party, actor, input.memberId);
    // 진행자 바꾸기: 직접 넘기기는 맞히기 중에만 막음 (투표는 어느 단계든)
    case "handOverHost":
      if (currentRound(party)?.phase === "guess") throw new GameError("handOverDuringGuess");
      return transferHost(party, input.memberId);
    case "proposeHost": {
      if (!actor.memberId) throw new GameError("joinFirst");
      if (party.members.length < 2) throw new GameError("electionNeedsTwoPlayers");
      const now = Date.now();
      if (openElection(party, now)) throw new GameError("electionOpen");
      const candidate = party.members.find((member) => member.id === input.candidateId);
      if (!candidate) throw new GameError("pickAMember");
      if (candidate.id === party.hostMemberId) throw new GameError("alreadyHost");
      const election: HostElection = {
        id: crypto.randomUUID(),
        candidateId: candidate.id,
        proposerId: actor.memberId,
        electorate: party.members.map((member) => member.id),
        approvals: [actor.memberId],
        openedAt: now,
      };
      party.hostElection = election;
      return;
    }
    case "approveHost": {
      const election = requireElection(party, input.electionId);
      if (!actor.memberId || !election.electorate.includes(actor.memberId))
        throw new GameError("notInElection");
      if (!election.approvals.includes(actor.memberId)) election.approvals.push(actor.memberId);
      return transferIfMajority(party, election);
    }
    case "cancelHostElection": {
      // 제안한 사람은 취소, 진행자는 거절
      const election = requireElection(party, input.electionId);
      if (actor.role !== "host" && actor.memberId !== election.proposerId)
        throw new GameError("hostOnly", {}, 403);
      delete party.hostElection;
      return;
    }
    case "end":
      return endParty(party);
    default:
      throw new GameError("unknownAction");
  }
}
