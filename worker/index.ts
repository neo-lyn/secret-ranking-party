import handler from "vinext/server/fetch-handler";
import { deleteExpired } from "../lib/server/store";

// 모든 응답에 붙이는 보안 헤더 (iframe 클릭 가로채기 방지 등)
const securityHeaders: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "same-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};

const worker = {
  async fetch(request: Request, env: Cloudflare.Env, ctx: ExecutionContext) {
    const response = await handler.fetch(request, env, ctx);
    const headers = new Headers(response.headers);
    for (const [name, value] of Object.entries(securityHeaders))
      if (!headers.has(name)) headers.set(name, value);
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  },
  // 정기 작업 (wrangler.jsonc의 triggers): 만료된 파티·시도 기록 삭제
  async scheduled() {
    await deleteExpired();
  },
};

export default worker;
