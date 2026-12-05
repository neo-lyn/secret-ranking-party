import { LIMITS, type Actor, type Party } from "../party/types";

// 읽고 입력하기 쉬운 글자 (0/O, 1/I/L 제외)
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function randomCode(length: number) {
  // 256은 32의 배수라 글자 확률이 고름
  return Array.from(
    crypto.getRandomValues(new Uint8Array(length)),
    (byte) => CODE_ALPHABET[byte % 32],
  ).join("");
}

// 파티 코드 (6자리)
export const newPartyCode = () => randomCode(LIMITS.partyCodeLength);

// 이어하기용 개인 코드 (10자리)
export const newPersonalCode = () => randomCode(LIMITS.personalCodeLength);

// 브라우저 토큰 (해시만 저장)
function toHex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function newToken() {
  return toHex(crypto.getRandomValues(new Uint8Array(32)));
}

export async function sha256(text: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return toHex(new Uint8Array(digest));
}

// 개인 코드는 파티 코드와 함께 해시
export const personalCodeHash = (partyCode: string, personalCode: string) =>
  sha256(`${partyCode}:${personalCode}`);

// 방 비밀번호도 파티 코드와 함께 해시 (개인 코드 해시와 겹치지 않게 구분 글자)
export const passwordHash = (partyCode: string, password: string) =>
  sha256(`${partyCode}:password:${password}`);

// 토큰 해시로 요청한 사람 찾기
// 진행자인 참가자의 세션은 진행자 세션 목록(최근 5개)으로만 인정 (참가자 칸의 옛 세션은 무시)
export function identify(party: Party, tokenHash: string): Actor {
  if (tokenHash === party.hostTokenHash || party.hostSessionHashes.includes(tokenHash))
    return { role: "host", memberId: party.hostMemberId ?? null };
  const member = party.members.find(
    (candidate) =>
      candidate.tokenHash === tokenHash ||
      (candidate.id !== party.hostMemberId && candidate.sessionHashes.includes(tokenHash)),
  );
  if (!member) return { role: "guest", memberId: null };
  return { role: member.id === party.hostMemberId ? "host" : "member", memberId: member.id };
}

// 강퇴된 브라우저·세션인지 (새 닉네임으로 입장해도 거절)
export function isKicked(party: Party, tokenHash: string) {
  return party.kicked.some((person) => person.tokenHashes.includes(tokenHash));
}
