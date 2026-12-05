import type { MessageKey, MessageParams } from "./i18n";

// API 실패. 화면 언어로 보여 주도록 메시지 키를 담는다
export class ApiError extends Error {
  constructor(
    readonly code: MessageKey,
    readonly params: MessageParams = {},
    readonly detail?: ApiError,
  ) {
    super(code);
  }
}

type ErrorBody = {
  error?: MessageKey;
  params?: MessageParams;
  detail?: { error: MessageKey; params?: MessageParams };
};

// 시간 제한 있는 요청. 실패는 모두 ApiError로
export async function requestJson<T>(
  url: string,
  init: RequestInit = {},
  timeout = 15_000,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    // 게이트웨이 오류 페이지는 JSON이 아님
    if (!response.headers.get("content-type")?.includes("application/json"))
      throw new ApiError("serverUnreachable");
    const data = (await response.json()) as T & ErrorBody;
    if (!response.ok) {
      const detail = data.detail && new ApiError(data.detail.error, data.detail.params);
      throw new ApiError(data.error ?? "serverError", data.params, detail);
    }
    return data;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (controller.signal.aborted) throw new ApiError("requestTimeout");
    // 네트워크가 끊기면 TypeError
    throw new ApiError(error instanceof TypeError ? "offline" : "serverError");
  } finally {
    clearTimeout(timer);
  }
}
