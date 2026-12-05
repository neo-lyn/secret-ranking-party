import { addMember, applyAction, createParty, type PartyAction } from "@/lib/party/actions";
import { GameError } from "@/lib/party/errors";
import { cleanPassword, cleanText, normalizeCode } from "@/lib/party/rules";
import { LIMITS, type Actor, type Party } from "@/lib/party/types";
import { guestView, partyView, type RoomView, type Viewer } from "@/lib/party/view";
import {
  identify,
  isKicked,
  newPartyCode,
  newPersonalCode,
  newToken,
  passwordHash,
  personalCodeHash,
  sha256,
} from "@/lib/server/identity";
import {
  ARCHIVE_LIFETIME,
  PARTY_LIFETIME,
  checkSecret,
  countAttempt,
  deleteParty,
  insertParty,
  loadParty,
  saveParty,
  type StoredParty,
} from "@/lib/server/store";

export const dynamic = "force-dynamic";

const MAX_BODY = 120_000;
const JOIN_PASSWORD_LIMIT = 10;
const RESUME_LIMIT = 8;

function respond(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

function errorResponse(error: unknown) {
  if (error instanceof GameError) {
    const detail = error.detail && { error: error.detail.code, params: error.detail.params };
    return respond({ error: error.code, params: error.params, detail }, error.status);
  }
  if (error instanceof SyntaxError) return respond({ error: "badRequest" }, 400);
  console.error(error);
  return respond({ error: "serverError" }, 500);
}

// 진행자는 진행자 토큰 그대로 참가자 명단에 들어감 (새 토큰·개인 코드 없음)
function addHostMember(party: Party, name: unknown): Actor {
  const member = addMember(party, { name, tokenHash: party.hostTokenHash });
  party.hostMemberId = member.id;
  return { role: "host", memberId: member.id };
}

// 손님은 이름·인원 같은 입장 정보만, 나머지는 역할에 맞는 방 화면
function viewFor(stored: StoredParty, viewer: Actor | Viewer, includeHistory = false): RoomView {
  const meta = { code: stored.code, expiresAt: stored.expiresAt };
  const { role, memberId } = viewer;
  if (role === "guest") return guestView(stored.party, meta);
  return partyView(stored.party, { role, memberId }, { ...meta, includeHistory });
}

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const stored = await loadParty(normalizeCode(url.searchParams.get("code")));
    const includeHistory = url.searchParams.get("history") === "1";
    // TV 링크는 신원 없이 화면용 데이터. 키가 맞아야 열림
    if (url.searchParams.get("screen") === "tv") {
      if (request.headers.get("X-TV-Key") !== stored.party.tvKey)
        throw new GameError("tvKeyInvalid", {}, 403);
      return respond(viewFor(stored, { role: "screen", memberId: null }, includeHistory));
    }
    const tokenHash = await sha256(request.headers.get("X-Party-Token") ?? "");
    if (isKicked(stored.party, tokenHash)) throw new GameError("kicked", {}, 403);
    return respond(viewFor(stored, identify(stored.party, tokenHash), includeHistory));
  } catch (error) {
    return errorResponse(error);
  }
}

async function createPartyRequest(request: Request, body: Record<string, unknown>) {
  if ((await countAttempt(request, "create")) > 20) throw new GameError("tooManyParties", {}, 429);

  const name = cleanText(body.name, LIMITS.partyNameLength);
  if (!name) throw new GameError("partyNameRequired");
  // 생략하거나 비워 둔 경우만 비밀번호 없는 방으로 만든다.
  const password =
    body.password === undefined || body.password === "" ? "" : cleanPassword(body.password);

  const hostToken = newToken();
  const hostTokenHash = await sha256(hostToken);
  const expiresAt = Date.now() + PARTY_LIFETIME;
  // 코드가 겹치면 다시 뽑기
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = newPartyCode();
    const recoveryCode = newPersonalCode();
    const party = createParty(name, hostTokenHash, newToken());
    party.hostRecoveryHash = await personalCodeHash(code, recoveryCode);
    if (password) party.passwordHash = await passwordHash(code, password);
    const stored = { code, party, expiresAt };
    if (await insertParty(stored)) {
      const host: Actor = { role: "host", memberId: null };
      return { token: hostToken, recoveryCode, view: viewFor({ ...stored, revision: 0 }, host) };
    }
  }
  throw new GameError("tryAgain", {}, 503);
}

type Change = (stored: StoredParty, actor: Actor) => Promise<Actor | void> | Actor | void;

// 불러오기 → 변경 → 저장 (그사이 다른 저장이 있으면 재시도)
// change는 파티를 직접 고치고, 입장처럼 신원이 바뀌면 새 actor를 돌려줌
// 돌려주지 않으면 바뀐 상태로 다시 알아봄 (진행자가 바뀐 경우)
// 강퇴된 브라우저는 어떤 요청이든 거절
async function updateParty(code: string, tokenHash: string, change: Change) {
  for (let attempt = 0; attempt < 12; attempt++) {
    const stored = await loadParty(code);
    if (isKicked(stored.party, tokenHash)) throw new GameError("kicked", {}, 403);
    const wasEnded = stored.party.ended;
    const sender = identify(stored.party, tokenHash);
    const actor = (await change(stored, sender)) ?? identify(stored.party, tokenHash);
    if (stored.party.ended && !wasEnded) stored.expiresAt = Date.now() + ARCHIVE_LIFETIME;
    if (await saveParty(stored)) return viewFor(stored, actor);
  }
  throw new GameError("busyRetry", {}, 409);
}

export async function POST(request: Request) {
  try {
    const origin = request.headers.get("origin");
    if (origin && origin !== new URL(request.url).origin) throw new GameError("forbidden", {}, 403);
    if (Number(request.headers.get("content-length")) > MAX_BODY)
      throw new GameError("bodyTooLarge");
    // 글자 수가 아니라 바이트로 제한 (한글은 글자당 3바이트)
    const bytes = await request.arrayBuffer();
    if (bytes.byteLength > MAX_BODY) throw new GameError("bodyTooLarge");
    const parsed: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
      throw new GameError("badRequest");
    const body = parsed as Record<string, unknown>;

    if (body.action === "create") return respond(await createPartyRequest(request, body));

    const code = normalizeCode(body.code);
    const tokenHash = await sha256(request.headers.get("X-Party-Token") ?? "");

    switch (body.action) {
      case "deleteParty": {
        const stored = await loadParty(code);
        if (identify(stored.party, tokenHash).role !== "host")
          throw new GameError("hostOnly", {}, 403);
        await deleteParty(stored);
        return respond({ deleted: true });
      }

      case "join": {
        const token = newToken();
        const recoveryCode = newPersonalCode();
        // 이미 참가했거나 진행자면 보낸 토큰을 그대로 씀
        let keepsSentToken = false;
        const view = await updateParty(code, tokenHash, async ({ party }, actor) => {
          if (party.ended) throw new GameError("partyEnded");
          if (actor.memberId) {
            keepsSentToken = true;
            return actor;
          }
          // 참여하지 않은 진행자가 코드로 들어오면 두 번째 신원 대신 진행자로 참가
          if (actor.role === "host") {
            keepsSentToken = true;
            return addHostMember(party, body.name);
          }
          // 비밀번호는 처음 입장할 때만 확인
          if (party.passwordHash) {
            if (typeof body.password !== "string" || !body.password.trim())
              throw new GameError("passwordRequired");
            const password = cleanPassword(body.password);
            const matched = (await passwordHash(code, password)) === party.passwordHash;
            await checkSecret(
              request,
              `join:${code}`,
              JOIN_PASSWORD_LIMIT,
              "wrongPassword",
              matched,
            );
          }
          const member = addMember(party, {
            name: body.name,
            tokenHash: await sha256(token),
            recoveryHash: await personalCodeHash(code, recoveryCode),
          });
          return { role: "member", memberId: member.id };
        });
        return respond(keepsSentToken ? { view } : { token, recoveryCode, view });
      }

      case "joinHost": {
        const view = await updateParty(code, tokenHash, ({ party }, actor) => {
          if (actor.role !== "host") throw new GameError("hostOnly", {}, 403);
          if (party.ended) throw new GameError("partyEnded");
          if (actor.memberId) return actor;
          return addHostMember(party, body.name);
        });
        return respond({ view });
      }

      case "resume": {
        const personalCode = normalizeCode(body.personalCode);
        const token = newToken();
        const sessionHash = await sha256(token);
        const recoveryHash = await personalCodeHash(code, personalCode);
        const view = await updateParty(code, tokenHash, async ({ party }) => {
          const isHost = party.hostRecoveryHash === recoveryHash;
          const member = party.members.find((candidate) => candidate.recoveryHash === recoveryHash);
          await checkSecret(
            request,
            `resume:${code}`,
            RESUME_LIMIT,
            "wrongPersonalCode",
            isHost || !!member,
          );
          // 원래 브라우저도 계속 쓰도록 최근 세션 몇 개 유지
          // (함께 참여한 진행자는 참가자 코드와 같으니 진행자를 먼저 확인)
          if (!isHost && member) {
            member.sessionHashes = [...member.sessionHashes, sessionHash].slice(-LIMITS.sessions);
            return { role: "member", memberId: member.id };
          }
          party.hostSessionHashes = [...party.hostSessionHashes, sessionHash].slice(
            -LIMITS.sessions,
          );
          return { role: "host", memberId: party.hostMemberId ?? null };
        });
        return respond({ token, recoveryCode: personalCode, view });
      }

      case "issueRecovery": {
        const recoveryCode = newPersonalCode();
        const recoveryHash = await personalCodeHash(code, recoveryCode);
        // 함께 참여한 진행자는 두 곳 모두 바꿈 (예전 코드가 참가자 코드로 남지 않게)
        const view = await updateParty(code, tokenHash, ({ party }, actor) => {
          if (actor.role !== "host" && !actor.memberId) throw new GameError("joinFirst", {}, 403);
          if (actor.role === "host") party.hostRecoveryHash = recoveryHash;
          if (actor.memberId)
            party.members.find((member) => member.id === actor.memberId)!.recoveryHash =
              recoveryHash;
        });
        return respond({ recoveryCode, view });
      }

      case "setPassword": {
        const view = await updateParty(code, tokenHash, async ({ party }, actor) => {
          if (actor.role !== "host") throw new GameError("hostOnly", {}, 403);
          if (party.ended) throw new GameError("partyEnded");
          // 삭제 버튼이 보내는 빈 문자열만 비밀번호를 없앰
          party.passwordHash =
            body.password === ""
              ? undefined
              : await passwordHash(code, cleanPassword(body.password));
        });
        return respond({ view });
      }

      case "kick": {
        const view = await updateParty(code, tokenHash, async ({ party }, actor) => {
          applyAction(party, actor, body as PartyAction);
          // 새 비밀번호가 틀리면 여기서 멈춰 강퇴도 저장되지 않음
          if (body.newPassword !== undefined)
            party.passwordHash = await passwordHash(code, cleanPassword(body.newPassword));
        });
        return respond({ view });
      }

      default: {
        const view = await updateParty(code, tokenHash, ({ party }, actor) => {
          applyAction(party, actor, body as PartyAction);
        });
        return respond({ view });
      }
    }
  } catch (error) {
    return errorResponse(error);
  }
}
