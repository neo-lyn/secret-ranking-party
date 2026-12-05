export type QuestionType = "people" | "choice";

// 투표 뒤 맞히는 퀴즈
// answer: N등 답 / rank: 특정 사람의 등수 / voter: 특정 참가자의 선택 / later: 투표 후 진행자가 고름
export type QuizMode = "answer" | "rank" | "voter" | "later";
export type ChosenQuizMode = Exclude<QuizMode, "later">;

export type Question = {
  id: string;
  title: string;
  type: QuestionType;
  // 객관식 선택지 (참가자 질문은 비움)
  options: string[];
  quizMode: QuizMode;
  // answer 퀴즈의 등수
  target: number;
  // rank·voter 퀴즈의 대상 (닉네임)
  targetPerson: string;
  reasonRequired: boolean;
};

// 골랐지만 아직 시작 전인 퀴즈 (TV에 먼저 보임)
export type QuizDraft = {
  id: string;
  quizMode: ChosenQuizMode;
  target: number;
  targetPerson: string;
  voterId?: string;
  random: boolean;
};

export type Phase = "vote" | "locked" | "guess" | "reveal";

export type Round = Omit<Question, "quizMode"> & {
  quizMode: QuizMode;
  phase: Phase;
  // memberId → 답
  votes: Record<string, string>;
  // memberId → 추측
  guesses: Record<string, string>;
  // memberId → 이유 (공개 후 익명 표시)
  reasons: Record<string, string>;
  voterId?: string;
  quizDraft?: QuizDraft;
  // 종료 후에는 공개된 결과만 남긴다.
  result?: {
    rankings: { answer: string; votes: number; rank: number }[];
    answers: string[];
    reasons: { answer: string; text: string }[];
    voteCount: number;
    guessCount: number;
  };
  // 맞히기 전에 끝났으면 false (점수 없음)
  scored: boolean;
  closedEarly: boolean;
};

export type Member = {
  id: string;
  name: string;
  // 브라우저 토큰의 SHA-256 (진행자는 진행자 해시 재사용)
  tokenHash: string;
  // `${code}:${personalCode}`의 SHA-256 (다른 기기에서 이어하기)
  recoveryHash?: string;
  // 이어하기로 추가된 토큰 해시
  sessionHashes: string[];
};

export type Party = {
  name: string;
  members: Member[];
  rounds: Round[];
  queue: Question[];
  // 질문 목록이 바뀔 때마다 증가 (동시 편집 감지)
  queueRevision: number;
  ended: boolean;
  finishedAt?: number;
  finalScores?: Record<string, number>;
  unplayedCount?: number;
  // 처음 진행자 브라우저 토큰의 SHA-256
  hostTokenHash: string;
  hostMemberId?: string;
  hostRecoveryHash?: string;
  // 이어하기로 추가된 진행자 토큰 해시
  hostSessionHashes: string[];
  // 최근 랜덤 퀴즈 대상 (같은 사람 반복 방지)
  recentRandomPeople: string[];
  // `${code}:password:${비밀번호}`의 SHA-256 (없으면 코드만으로 입장)
  passwordHash?: string;
  // TV 링크에 들어가는 무작위 키 (진행자 응답에만 보냄)
  tvKey: string;
  // 강퇴된 사람의 닉네임과 브라우저·세션 토큰 해시
  kicked: { name: string; tokenHashes: string[] }[];
  // 열려 있는 진행자 바꾸기 제안 (한 번에 하나)
  hostElection?: HostElection;
};

// 진행자 바꾸기 제안. electorate는 제안한 순간의 참가자 (뒤에 들어온 사람은 투표 못 함)
export type HostElection = {
  id: string;
  candidateId: string;
  proposerId: string;
  electorate: string[];
  approvals: string[];
  openedAt: number;
};

// 진행자 바꾸기 제안은 10분 뒤 사라짐
export const HOST_ELECTION_LIFETIME = 10 * 60_000;

export type Actor = { role: "host" | "member" | "guest"; memberId: string | null };

export const LIMITS = {
  members: 40,
  sessions: 5,
  queue: 50,
  rounds: 50,
  maxRank: 40,
  nameLength: 12,
  partyNameLength: 60,
  titleLength: 160,
  optionLength: 80,
  answerLength: 80,
  reasonLength: 120,
  minChoices: 2,
  maxChoices: 12,
  partyCodeLength: 6,
  personalCodeLength: 10,
  passwordMin: 4,
  passwordMax: 20,
} as const;

// '해당 순위 없음' 추측 값. 투표 값으로는 못 씀
export const NO_ANSWER = "__none__";
