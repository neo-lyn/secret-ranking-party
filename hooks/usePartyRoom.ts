"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, requestJson } from "@/lib/client-request";
import type { PartyAction } from "@/lib/party/actions";
import { normalizeCode } from "@/lib/party/rules";
import type { RoomView } from "@/lib/party/view";
import { roomPath } from "@/lib/room-path";
import {
  forgetSavedParty,
  loadSavedParties,
  markKicked,
  moveSavedRole,
  savedIdentity,
  updateSavedParty,
} from "@/lib/saved-parties";

// 방 안에서 보내는 행동 (게임 행동 + 진행자 참가 + 개인 코드 발급 + 방 비밀번호)
type RoomAction =
  | PartyAction
  | { action: "joinHost"; name: string }
  | { action: "issueRecovery" }
  | { action: "setPassword"; password: string }
  | { action: "kick"; memberId: string; newPassword?: string };
export type Act = (action: RoomAction) => Promise<boolean>;

// 신원을 만들거나 되찾는 행동 (방 밖에서 보냄)
export type EntryAction =
  | { action: "create"; name: string; password: string }
  | { action: "join"; code: string; name: string; password: string }
  | { action: "resume"; code: string; personalCode: string };

type ActionResponse = { view: RoomView; token?: string; recoveryCode?: string };

const POLL_INTERVAL = 2000;

// 만료되거나 없는 파티 (다시 물어도 같은 답)
export function isPartyGone(error: unknown) {
  return error instanceof ApiError && error.code === "partyNotFound";
}

// TV 키가 틀린 링크 (다시 물어도 같은 답)
export function isTvKeyRejected(error: unknown) {
  return error instanceof ApiError && error.code === "tvKeyInvalid";
}

// 진행자가 내보낸 브라우저 (다시 물어도 같은 답)
export function wasKicked(error: unknown) {
  return error instanceof ApiError && error.code === "kicked";
}

// 파티 연결: 상태 폴링 + 행동 보내기
// asHost로 진행자/참가자 토큰 중 무엇을 쓸지 정함 (진행자가 바뀌면 돌려주는 asHost가 따라감)
export function usePartyRoom(options: {
  code: string;
  asHost: boolean;
  tv: boolean;
  tvKey: string;
  withHistory: boolean;
}) {
  const [code, setCode] = useState(options.code);
  const [view, setView] = useState<RoomView | null>(null);
  const [loading, setLoading] = useState(!!options.code);
  const [deleted, setDeleted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [personalCode, setPersonalCode] = useState("");
  // 진행자 토큰 칸을 쓰는지. 처음엔 주소의 host=1, 진행자가 바뀌면 새 역할을 따름
  const [asHost, setAsHost] = useState(options.asHost);
  const hostSlot = useRef(options.asHost);

  const token = useRef("");
  const sending = useRef(false);
  const polling = useRef(false);
  // 행동을 보낼 때마다 증가 (먼저 시작한 폴링이 새 상태를 덮지 않게)
  const version = useRef(0);
  // 지금 보이는 오류가 폴링에서 났는지. 폴링이 성공하면 폴링 오류만 지움 (행동 오류는 다음 행동까지 유지)
  const pollFailed = useRef(false);

  useEffect(() => {
    if (!options.code || options.tv) return;
    const identity = savedIdentity(loadSavedParties()[options.code], options.asHost);
    token.current = identity.token;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage is only readable after mount
    setPersonalCode(identity.personalCode);
    if (identity.asHost === options.asHost) return;
    // 진행자가 바뀌기 전의 host=1 링크: 참가자 토큰으로 이어 가고 주소도 맞춤
    hostSlot.current = identity.asHost;
    setAsHost(identity.asHost);
    const results = new URL(location.href).searchParams.get("results") === "1";
    history.replaceState({}, "", roomPath(options.code, { asHost: identity.asHost, results }));
  }, [options.code, options.asHost, options.tv]);

  // 진행자가 바뀌어 이 토큰의 역할이 달라지면 저장 칸과 주소를 맞춤
  // (새로고침해도 같은 역할로 보이게. 손님이 된 예전 진행자는 개인 코드도 무효)
  const followRole = useCallback(
    (next: RoomView) => {
      const nowHost = next.role === "host";
      if (next.role === "screen" || !token.current || nowHost === hostSlot.current) return;
      hostSlot.current = nowHost;
      setAsHost(nowHost);
      moveSavedRole(code, next.role);
      if (next.role === "guest") setPersonalCode("");
      const results = new URL(location.href).searchParams.get("results") === "1";
      history.replaceState({}, "", roomPath(code, { asHost: nowHost, results }));
    },
    [code],
  );

  const refresh = useCallback(async () => {
    if (!code || polling.current || sending.current) return;
    polling.current = true;
    const startedAt = version.current;
    try {
      const params = new URLSearchParams({ code });
      if (options.tv) params.set("screen", "tv");
      if (options.withHistory) params.set("history", "1");
      const headers: Record<string, string> = options.tv
        ? { "X-TV-Key": options.tvKey }
        : { "X-Party-Token": token.current };
      const next = await requestJson<RoomView>(`/api/party?${params}`, {
        headers,
        cache: "no-store",
      });
      if (startedAt === version.current) {
        followRole(next);
        setView(next);
        if (pollFailed.current) setError(null);
        pollFailed.current = false;
      }
    } catch (failure) {
      if (isPartyGone(failure)) forgetSavedParty(code);
      if (wasKicked(failure)) markKicked(code);
      if (startedAt === version.current) {
        if (isPartyGone(failure) || isTvKeyRejected(failure)) setView(null);
        setError(failure);
        pollFailed.current = true;
      }
    } finally {
      polling.current = false;
      setLoading(false);
    }
  }, [code, options.tv, options.tvKey, options.withHistory, followRole]);

  // 끝났거나 없어진 파티, 키가 틀린 TV, 강퇴된 브라우저는 더 바뀌지 않으니 폴링 중단
  // (방치된 TV가 무료 한도를 쓰지 않게)
  const settled =
    deleted || !!view?.ended || isPartyGone(error) || isTvKeyRejected(error) || wasKicked(error);

  // 보관 기한이 지나면 서버에 묻지 않고도 화면을 비움
  // (오프라인이거나 폴링을 멈춘 끝난 파티에도 이름·점수·방 코드가 남지 않게)
  const expiresAt = view?.expiresAt ?? null;
  useEffect(() => {
    if (expiresAt === null) return;
    let timer: ReturnType<typeof setTimeout>;
    const checkExpiry = () => {
      clearTimeout(timer);
      const remaining = expiresAt - Date.now();
      if (remaining > 0) {
        timer = setTimeout(checkExpiry, remaining);
        return;
      }
      version.current++;
      if (!options.tv) forgetSavedParty(code);
      setView(null);
      setError(new ApiError("partyNotFound"));
    };
    checkExpiry();
    // 잠든 탭은 타이머가 늦게 깨므로 다시 보일 때도 확인
    document.addEventListener("visibilitychange", checkExpiry);
    window.addEventListener("pageshow", checkExpiry);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", checkExpiry);
      window.removeEventListener("pageshow", checkExpiry);
    };
  }, [expiresAt, code, options.tv]);

  // 보이는 동안 2초마다 폴링 (TV는 항상), 다시 보이면 바로
  useEffect(() => {
    if (!code || settled) return;
    refresh();
    const refreshIfVisible = () => {
      if (!document.hidden) refresh();
    };
    const timer = setInterval(() => {
      if (options.tv || !document.hidden) refresh();
    }, POLL_INTERVAL);
    window.addEventListener("online", refreshIfVisible);
    document.addEventListener("visibilitychange", refreshIfVisible);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", refreshIfVisible);
      document.removeEventListener("visibilitychange", refreshIfVisible);
    };
  }, [code, refresh, options.tv, settled]);

  const send = useCallback(
    async (body: RoomAction | EntryAction | { action: "deleteParty" }) => {
      if (sending.current) return false;
      sending.current = true;
      version.current++;
      setBusy(true);
      setError(null);
      pollFailed.current = false;
      // 코드로 들어올 때도 이 브라우저가 그 파티에서 쓰던 토큰을 보냄 (이미 참가했거나 강퇴된 경우)
      const requestCode = "code" in body ? normalizeCode(body.code) : code;
      const saved =
        body.action === "join" || body.action === "resume"
          ? savedIdentity(loadSavedParties()[requestCode], requestCode === code && hostSlot.current)
          : undefined;
      const activeToken = requestCode === code ? token.current : "";
      const sentToken = activeToken || saved?.token || "";
      try {
        const response = await requestJson<ActionResponse | { deleted: true }>("/api/party", {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Party-Token": sentToken },
          body: JSON.stringify({ ...body, code: requestCode }),
        });
        if ("deleted" in response) {
          forgetSavedParty(requestCode);
          token.current = "";
          setPersonalCode("");
          setView(null);
          setDeleted(true);
          history.replaceState({}, "", "/");
          return true;
        }
        const next = response.view;
        token.current = response.token ?? sentToken;
        const entering =
          body.action === "create" || body.action === "join" || body.action === "resume";
        if (entering) {
          hostSlot.current = next.role === "host";
          setAsHost(hostSlot.current);
          // 저장한 신원으로 다시 들어왔으면(새 토큰 없음) 폴링 전에 바뀐 역할과 개인 코드도 이어 감
          if (!response.token && saved?.token === sentToken && next.role !== "screen") {
            if (saved.asHost !== hostSlot.current) moveSavedRole(next.code, next.role);
            setPersonalCode(saved.personalCode);
          }
        } else followRole(next);
        if (response.token || response.recoveryCode) {
          const isHost = next.role === "host";
          // 진행자는 코드로 들어와도 새 토큰을 받지 않으므로, 진행자 칸 토큰을 보냈는데
          // 새 신원을 받았다면 그 토큰은 이미 진행 권한을 잃은 것
          const hostSlotExpired =
            body.action === "join" && !!saved?.token && saved.asHost && saved.token === sentToken;
          updateSavedParty(next.code, {
            partyName: next.name,
            [isHost ? "hostToken" : "playerToken"]: token.current,
            ...(response.recoveryCode && {
              [isHost ? "hostPersonalCode" : "playerPersonalCode"]: response.recoveryCode,
            }),
            ...(hostSlotExpired && { hostToken: undefined, hostPersonalCode: undefined }),
          });
          if (response.recoveryCode) setPersonalCode(response.recoveryCode);
        }
        if (entering) {
          setCode(next.code);
          history.pushState({}, "", roomPath(next.code, { asHost: next.role === "host" }));
        }
        setView(next);
        return true;
      } catch (failure) {
        if (isPartyGone(failure) && requestCode === code) {
          forgetSavedParty(code);
          setView(null);
        }
        if (wasKicked(failure)) markKicked(requestCode);
        setError(failure);
        return false;
      } finally {
        sending.current = false;
        setBusy(false);
      }
    },
    [code, followRole],
  );

  // 방 안 화면에는 방 안 행동만 넘김
  const act: Act = send;
  return { code, view, loading, busy, error, personalCode, asHost, send, act, refresh, deleted };
}
