import { env } from "cloudflare:workers";
import { GameError } from "../party/errors";
import { LIMITS, type Party } from "../party/types";
import { sha256 } from "./identity";

const DAY = 86_400_000;
export const PARTY_LIFETIME = DAY;
export const ARCHIVE_LIFETIME = 7 * DAY;
const RATE_WINDOW = 15 * 60_000;
// D1 한 행 상한(2,000,000바이트)보다 조금 작게
const MAX_STATE_BYTES = 1_900_000;

// 저장된 파티 (상태 + 충돌 확인용 revision)
export type StoredParty = {
  code: string;
  party: Party;
  revision: number;
  expiresAt: number;
};

type PartyRow = {
  code: string;
  state: string;
  revision: number;
  expires_at: number;
};

function database() {
  if (!env.DB) throw new Error("D1 binding `DB` is missing. Check wrangler.jsonc.");
  return env.DB;
}

export async function loadParty(code: string): Promise<StoredParty> {
  const row = await database()
    .prepare(
      "SELECT code, state, revision, expires_at FROM parties WHERE code = ? AND expires_at > ?",
    )
    .bind(code, Date.now())
    .first<PartyRow>();
  if (!row) throw new GameError("partyNotFound", {}, 404);

  const party = JSON.parse(row.state) as Party;
  // 끝난 파티는 끝난 때부터 1주일 보관
  const expiresAt = party.finishedAt
    ? Math.min(row.expires_at, party.finishedAt + ARCHIVE_LIFETIME)
    : row.expires_at;
  if (expiresAt <= Date.now()) throw new GameError("partyNotFound", {}, 404);

  return { code, party, revision: row.revision, expiresAt };
}

// 새 파티 저장 (코드 중복이면 false)
export async function insertParty(stored: Omit<StoredParty, "revision">) {
  const result = await database()
    .prepare(
      "INSERT OR IGNORE INTO parties (code, state, revision, expires_at) VALUES (?, ?, 0, ?)",
    )
    .bind(stored.code, JSON.stringify(stored.party), stored.expiresAt)
    .run();
  return result.meta.changes > 0;
}

// 저장 (불러온 뒤 다른 저장이 있었으면 false)
export async function saveParty(stored: StoredParty) {
  const state = JSON.stringify(stored.party);
  if (new TextEncoder().encode(state).length > MAX_STATE_BYTES)
    throw new GameError("partyTooBig", {}, 413);
  const result = await database()
    .prepare(
      "UPDATE parties SET state = ?, expires_at = ?, revision = revision + 1 WHERE code = ? AND revision = ?",
    )
    .bind(state, stored.expiresAt, stored.code, stored.revision)
    .run();
  return result.meta.changes > 0;
}

// 권한 확인 후 진행자가 바뀌었거나 같은 코드가 재사용되면 삭제하지 않는다.
export async function deleteParty(stored: StoredParty) {
  const result = await database()
    .prepare(
      "DELETE FROM parties WHERE code = ? AND revision = ? AND json_extract(state, '$.hostTokenHash') = ?",
    )
    .bind(stored.code, stored.revision, stored.party.hostTokenHash)
    .run();
  if (!result.meta.changes) throw new GameError("busyRetry", {}, 409);
}

async function attemptId(request: Request, key: string) {
  const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
  const message = `${key}:${ip}:${Math.floor(Date.now() / RATE_WINDOW)}`;
  // 기존 배포와 로컬 환경은 비밀키를 설정하기 전까지 이전 방식 유지
  if (!env.RATE_LIMIT_SECRET) return sha256(message);
  const encoder = new TextEncoder();
  const secret = await crypto.subtle.importKey(
    "raw",
    encoder.encode(env.RATE_LIMIT_SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", secret, encoder.encode(message));
  return btoa(String.fromCharCode(...new Uint8Array(signature)));
}

// 시도 횟수를 하나 올리고 새 값을 반환
async function increaseAttempts(id: string) {
  const attempts = await database()
    .prepare(
      "INSERT INTO rate_limits (id, attempts, expires_at) VALUES (?, 1, ?) ON CONFLICT(id) DO UPDATE SET attempts = attempts + 1 RETURNING attempts",
    )
    .bind(id, Date.now() + RATE_WINDOW)
    .first<number>("attempts");
  return attempts ?? 0;
}

// 15분 구간의 시도 횟수를 올리고 새 값을 반환 (파티 만들기)
export async function countAttempt(request: Request, key: string) {
  return increaseAttempts(await attemptId(request, key));
}

// 비밀번호·개인 코드 확인 결과를 받아들일지 정함. 같은 IP·방에서 15분에 틀린 시도 failureLimit번까지
// - 맞는 시도는 세지 않음: 같은 와이파이의 여러 명이 동시에 들어와도 막히지 않게
// - 확인 중인 요청은 정원만큼만: 한꺼번에 보낸 추측이 실패 기록 전에 모두 받아들여지지 않게
export async function checkSecret(
  request: Request,
  key: string,
  failureLimit: number,
  wrongError: "wrongPassword" | "wrongPersonalCode",
  matched: boolean,
) {
  const checkingId = await attemptId(request, `${key}:checking`);
  const failureId = await attemptId(request, key);
  try {
    if ((await increaseAttempts(checkingId)) > LIMITS.members)
      throw new GameError("tooManyAttempts", {}, 429);
    const failures = await database()
      .prepare("SELECT attempts FROM rate_limits WHERE id = ?")
      .bind(failureId)
      .first<number>("attempts");
    if ((failures ?? 0) >= failureLimit) throw new GameError("tooManyAttempts", {}, 429);
    if (matched) return;
    if ((await increaseAttempts(failureId)) > failureLimit)
      throw new GameError("tooManyAttempts", {}, 429);
    throw new GameError(wrongError);
  } finally {
    await database()
      .prepare("UPDATE rate_limits SET attempts = attempts - 1 WHERE id = ?")
      .bind(checkingId)
      .run();
  }
}

// 만료된 파티·시도 기록 삭제 (worker/index.ts의 정기 작업이 매시간 실행)
export async function deleteExpired() {
  const now = Date.now();
  await database().batch([
    database().prepare("DELETE FROM parties WHERE expires_at <= ?").bind(now),
    database().prepare("DELETE FROM rate_limits WHERE expires_at <= ?").bind(now),
  ]);
}
