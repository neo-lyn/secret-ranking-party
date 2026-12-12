// 이 브라우저가 참여한 파티 (파티 코드별, localStorage)
// 진행자·참가자 토큰은 따로 보관
export type SavedParty = {
  partyName: string;
  hostToken?: string;
  hostPersonalCode?: string;
  playerToken?: string;
  playerPersonalCode?: string;
  // 강퇴됨: 토큰은 남겨 서버가 알아보게 하고, 최근 파티 목록에서만 뺌
  kicked?: boolean;
};

const STORAGE_KEY = "ranking-party:parties";

type SavedParties = Record<string, SavedParty>;
type PartyChange = { code: string; update: SavedParty | null };

let lastKnown: SavedParties = {};
const pending: PartyChange[] = [];

function applyChange(parties: SavedParties, { code, update }: PartyChange) {
  const previous = parties[code];
  // 갱신한 방은 마지막에 넣어 최근 파티 순서를 유지한다.
  delete parties[code];
  if (update) parties[code] = { ...previous, ...update };
}

function readLatest(): SavedParties {
  const raw = localStorage.getItem(STORAGE_KEY);
  let parties: SavedParties;
  try {
    const stored = JSON.parse(raw ?? "{}");
    parties = stored && typeof stored === "object" && !Array.isArray(stored) ? stored : {};
  } catch {
    parties = { ...lastKnown };
  }
  // 다른 탭이 저장한 최신 목록 위에 이 탭에서 저장하지 못한 변경만 반영한다.
  for (const change of pending) applyChange(parties, change);
  return parties;
}

export function loadSavedParties(): SavedParties {
  try {
    lastKnown = readLatest();
  } catch {
    // 저장소를 차단한 브라우저에서는 이 탭의 사본을 사용한다.
  }
  return { ...lastKnown };
}

function saveChange(change: PartyChange) {
  pending.push(change);
  applyChange(lastKnown, change);
  try {
    lastKnown = readLatest();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(lastKnown));
    pending.length = 0;
  } catch {
    // 다음 저장 때 대기 중인 변경을 다시 반영한다.
  }
}

export function forgetSavedParty(code: string) {
  saveChange({ code, update: null });
}

export function updateSavedParty(code: string, update: SavedParty) {
  saveChange({ code, update });
}

// 주소의 host=1에 맞는 저장 칸의 토큰·개인 코드
export function savedIdentity(saved: SavedParty | undefined, asHost: boolean) {
  // 주소의 칸이 비어 있고 다른 칸에만 토큰이 있으면 그쪽으로 이어 감 (진행자가 바뀌기 전에 받은 링크)
  const useHost = asHost
    ? !!saved?.hostToken || !saved?.playerToken
    : !saved?.playerToken && !!saved?.hostToken;
  return {
    asHost: useHost,
    token: (useHost ? saved?.hostToken : saved?.playerToken) ?? "",
    personalCode: (useHost ? saved?.hostPersonalCode : saved?.playerPersonalCode) ?? "",
  };
}

// 진행자가 바뀌면 토큰·개인 코드를 새 역할 칸으로 옮김
// 함께 참여한 예전 진행자는 참가자 칸으로, 참여하지 않았으면(손님) 진행자 칸만 지움
export function moveSavedRole(code: string, role: "host" | "member" | "guest", token: string) {
  const saved = loadSavedParties()[code];
  if (!saved) return;
  // 다른 탭이 이미 옮겼거나 새 신원으로 들어왔으면 건드리지 않는다.
  if ((role === "host" ? saved.playerToken : saved.hostToken) !== token) return;
  const { partyName } = saved;
  if (role === "host") {
    updateSavedParty(code, {
      partyName,
      hostToken: saved.playerToken,
      hostPersonalCode: saved.playerPersonalCode,
      playerToken: undefined,
      playerPersonalCode: undefined,
    });
    return;
  }
  // 참가자 칸이 이미 있으면 그대로 둠
  const becomesPlayer = role === "member" && !saved.playerToken;
  updateSavedParty(code, {
    partyName,
    hostToken: undefined,
    hostPersonalCode: undefined,
    ...(becomesPlayer && {
      playerToken: saved.hostToken,
      playerPersonalCode: saved.hostPersonalCode,
    }),
  });
}

// 강퇴된 파티 표시 (토큰을 지우면 새 닉네임으로 다시 들어올 수 있어서 남김)
export function markKicked(code: string) {
  const saved = loadSavedParties()[code];
  if (saved) updateSavedParty(code, { partyName: saved.partyName, kicked: true });
}
