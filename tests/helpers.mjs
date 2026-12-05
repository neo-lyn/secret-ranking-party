import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { Miniflare } from "miniflare";

const outDir = mkdtempSync(join(tmpdir(), "ranking-party-test-"));

// TS 소스를 번들해서 불러오기. `cloudflare:workers`의 env는 globalThis.testEnv로 바꿔 끼움
export async function load(entry) {
  const outfile = join(outDir, `${entry.replace(/[\\/.]/g, "_")}.mjs`);
  await build({
    entryPoints: [entry],
    outfile,
    bundle: true,
    platform: "node",
    format: "esm",
    logLevel: "silent",
    alias: { "@": process.cwd() },
    plugins: [
      {
        name: "test-env",
        setup(b) {
          b.onResolve({ filter: /^cloudflare:workers$/ }, () => ({
            path: "env",
            namespace: "test",
          }));
          b.onLoad({ filter: /.*/, namespace: "test" }, () => ({
            contents: "export const env = globalThis.testEnv;",
          }));
        },
      },
    ],
  });
  return import(pathToFileURL(outfile).href);
}

// 마이그레이션을 적용한 메모리 D1 + API 호출 도우미
export async function startApi() {
  const mf = new Miniflare({
    modules: true,
    script: 'export default { fetch() { return new Response("ok") } }',
    d1Databases: ["DB"],
    compatibilityDate: "2026-05-15",
    cf: false,
  });
  const DB = await mf.getD1Database("DB");
  for (const file of readdirSync("migrations").sort()) {
    const sql = readFileSync(join("migrations", file), "utf8");
    // D1 exec는 줄마다 문장 하나로 읽음
    await DB.exec(
      sql
        .split("\n")
        .filter((line) => !line.startsWith("--"))
        .join(" "),
    );
  }
  globalThis.testEnv = { DB };
  const { GET, POST } = await load("app/api/party/route.ts");

  async function post(action, body = {}, token = "", ip = "1.1.1.1") {
    const response = await POST(
      new Request("http://localhost/api/party", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Party-Token": token,
          "cf-connecting-ip": ip,
        },
        body: JSON.stringify({ action, ...body }),
      }),
    );
    return { status: response.status, ...(await response.json()) };
  }

  // tvKey를 주면 TV 화면으로 조회 (tv만 주면 키 없이)
  async function get(code, { token = "", tv = false, tvKey = "", history = false } = {}) {
    const params = new URLSearchParams({ code });
    if (tv || tvKey) params.set("screen", "tv");
    if (history) params.set("history", "1");
    const headers = { "X-Party-Token": token, "X-TV-Key": tvKey };
    const response = await GET(new Request(`http://localhost/api/party?${params}`, { headers }));
    return { status: response.status, ...(await response.json()) };
  }

  // 진행자 + 참가자들로 파티 하나 만들기
  let createdCount = 0;
  async function partyWith(names, { hostPlays = true, password = "" } = {}) {
    // 파티 생성 횟수 제한에 걸리지 않도록 매번 다른 IP
    const created = await post(
      "create",
      { name: "테스트 파티", password },
      "",
      `10.0.0.${++createdCount}`,
    );
    const { code, tvKey } = created.view;
    const host = created.token;
    let hostId = null;
    if (hostPlays) hostId = (await post("joinHost", { code, name: "진행자" }, host)).view.memberId;
    const players = [];
    for (const name of names) players.push(await post("join", { code, name, password }));
    return { code, host, hostId, hostCode: created.recoveryCode, tvKey, players };
  }

  // 질문 목록 저장
  async function queue(party, questions) {
    const { queueRevision } = await get(party.code, { token: party.host });
    return post("saveQueue", { code: party.code, questions, queueRevision }, party.host);
  }

  // 다음 질문 시작 → round id
  async function startNext(party) {
    const { queueRevision } = await get(party.code, { token: party.host });
    const started = await post("startNext", { code: party.code, queueRevision }, party.host);
    return started.view.round.id;
  }

  return { DB, GET, POST, post, get, partyWith, queue, startNext, close: () => mf.dispose() };
}
