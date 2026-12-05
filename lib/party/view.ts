import { currentRound } from "./actions";
import { sitOutCounts } from "./quiz";
import { correctGuesses, guessChoices, publicReasons, rankAnswers, scoreRounds } from "./rules";
import { HOST_ELECTION_LIFETIME, type Member, type Party, type Round } from "./types";

// 방 안을 보는 사람. screen은 TV (신원·개인 답 없음)
// 참가하지 않은 손님은 guestView로 봄
export type Viewer = { role: "host" | "member" | "screen"; memberId: string | null };

// 보는 사람에게 보낼 질문 데이터
// 공개 전에는 득표·순위·이유를 아예 보내지 않음
function roundView(
  round: Round,
  memberId: string | null,
  members: Member[],
  answers: string[] | null,
) {
  const revealed = round.phase === "reveal";
  const voteCount = round.result?.voteCount ?? Object.keys(round.votes).length;
  const guessCount = round.result?.guessCount ?? Object.keys(round.guesses).length;
  // 본인 퀴즈의 대상은 맞히기를 쉼
  const voterQuiz = round.quizMode === "voter" && (round.phase === "guess" || revealed);
  // 대상이 강퇴돼 목록에 없으면 이미 빠져 있으니 다시 빼지 않음
  const voterSitsOut =
    voterQuiz && round.phase === "guess" && members.some((member) => member.id === round.voterId);
  return {
    id: round.id,
    title: round.title,
    type: round.type,
    options: round.options,
    phase: round.phase,
    quizMode: round.quizMode,
    target: round.target,
    targetPerson: round.targetPerson,
    quizDraft: round.phase === "locked" ? (round.quizDraft ?? null) : null,
    reasonRequired: round.reasonRequired,
    scored: round.scored,
    closedEarly: round.closedEarly,
    voteCount,
    guessCount,
    // 지금 단계(투표 또는 맞히기)에서 낸 사람 수
    submittedCount: round.phase === "guess" ? guessCount : voteCount,
    // 지금 단계에서 낼 사람 수
    expectedCount: voterSitsOut ? members.length - 1 : members.length,
    sittingOut: voterQuiz && !!memberId && round.voterId === memberId,
    myVote: memberId ? (round.votes[memberId] ?? null) : null,
    myGuess: memberId ? (round.guesses[memberId] ?? null) : null,
    myReason: memberId ? (round.reasons[memberId] ?? "") : "",
    guessOptions: round.phase === "guess" || revealed ? guessChoices(round) : [],
    rankings: revealed ? rankAnswers(round) : null,
    answers,
    reasons: revealed ? publicReasons(round) : null,
  };
}

function scoreboard(members: Member[], scores: Record<string, number>) {
  return members
    .map((member) => ({
      id: member.id,
      name: member.name,
      score: scores[member.id] ?? 0,
    }))
    .sort((a, b) => b.score - a.score);
}

// 진행자 바꾸기 제안 (참가자·진행자에게만. TV에는 보이지 않음)
function hostElectionView(party: Party, viewer: Viewer) {
  const election = party.hostElection;
  if (!election || viewer.role === "screen") return null;
  const expiresAt = election.openedAt + HOST_ELECTION_LIFETIME;
  if (expiresAt <= Date.now()) return null;
  const nameOf = (memberId: string) =>
    party.members.find((member) => member.id === memberId)?.name ?? "";
  const { memberId } = viewer;
  const approvedByMe = !!memberId && election.approvals.includes(memberId);
  return {
    id: election.id,
    candidateName: nameOf(election.candidateId),
    proposerName: nameOf(election.proposerId),
    approvals: election.approvals.length,
    // 제안 때 참가자 수의 과반
    needed: Math.floor(election.electorate.length / 2) + 1,
    approvedByMe,
    canApprove: !!memberId && election.electorate.includes(memberId) && !approvedByMe,
    isProposer: !!memberId && memberId === election.proposerId,
    expiresAt,
  };
}

export function partyView(
  party: Party,
  viewer: Viewer,
  meta: { code: string; expiresAt: number; includeHistory?: boolean },
) {
  const round = currentRound(party);
  const isHost = viewer.role === "host";
  // 진행자·TV는 누가 냈는지만 봄 (무엇을 냈는지는 X)
  const showSubmissions = !party.ended && (isHost || viewer.role === "screen") && !!round;
  const revealed = party.rounds.filter((past) => past.phase === "reveal");
  // 한 번 계산한 라운드 정답을 기록 화면과 참가자별 채점에 함께 쓴다.
  const revealedAnswers = new Map(revealed.map((past) => [past, correctGuesses(past)]));
  const viewRound = (past: Round) =>
    roundView(past, viewer.memberId, party.members, revealedAnswers.get(past) ?? null);
  const sitOuts = sitOutCounts(party);

  return {
    code: meta.code,
    expiresAt: meta.expiresAt,
    name: party.name,
    role: viewer.role,
    memberId: viewer.memberId,
    ended: party.ended,
    finishedAt: party.finishedAt ?? null,
    hasPassword: !!party.passwordHash,
    // TV 링크를 다시 줄 수 있게 진행자에게만
    tvKey: isHost ? party.tvKey : null,
    members: party.members.map((member) => ({
      id: member.id,
      name: member.name,
      // 진행자 바꾸기 후보에서 빼려고
      isHost: member.id === party.hostMemberId,
      voted: showSubmissions ? Object.hasOwn(round.votes, member.id) : null,
      guessed: showSubmissions ? Object.hasOwn(round.guesses, member.id) : null,
      sitOuts: sitOuts.get(member.id) ?? 0,
    })),
    round: round ? viewRound(round) : null,
    roundCount: party.rounds.length,
    completedCount: revealed.length,
    history: meta.includeHistory || party.ended ? revealed.map(viewRound) : [],
    queue: isHost ? party.queue : null,
    queueCount: party.unplayedCount ?? party.queue.length,
    queueRevision: party.queueRevision,
    scores: scoreboard(party.members, party.finalScores ?? scoreRounds(revealedAnswers)),
    hostElection: hostElectionView(party, viewer),
  };
}

export type PartyView = ReturnType<typeof partyView>;
export type RoundView = NonNullable<PartyView["round"]>;

// 참가하지 않은 사람에게 보낼 정보 (참가자 이름·질문·점수·기록은 없음)
type GuestView = {
  role: "guest";
  code: string;
  name: string;
  memberCount: number;
  needsPassword: boolean;
  ended: boolean;
  expiresAt: number;
};

export function guestView(party: Party, meta: { code: string; expiresAt: number }): GuestView {
  return {
    role: "guest",
    code: meta.code,
    name: party.name,
    memberCount: party.members.length,
    needsPassword: !!party.passwordHash,
    ended: party.ended,
    expiresAt: meta.expiresAt,
  };
}

// 서버가 돌려주는 화면 데이터
export type RoomView = PartyView | GuestView;
