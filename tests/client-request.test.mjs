import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { load } from "./helpers.mjs";

const { requestJson } = await load("lib/client-request.ts");
const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const failsWith = (code) => (error) => error.code === code;

test("성공하면 JSON을 돌려준다", async () => {
  globalThis.fetch = async () => Response.json({ ok: true });
  assert.deepEqual(await requestJson("/test"), { ok: true });
});

test("서버 오류 코드와 값을 그대로 전달한다", async () => {
  globalThis.fetch = async () =>
    Response.json({ error: "partyFull", params: { max: 40 } }, { status: 400 });
  await assert.rejects(
    requestJson("/test"),
    (error) => error.code === "partyFull" && error.params.max === 40,
  );
});

test("CSV 행 오류처럼 원인이 따로 있으면 함께 전달한다", async () => {
  globalThis.fetch = async () =>
    Response.json(
      { error: "csvRow", params: { row: 3 }, detail: { error: "csvQuizMode" } },
      { status: 400 },
    );
  await assert.rejects(requestJson("/test"), (error) => error.detail.code === "csvQuizMode");
});

test("게이트웨이 HTML 오류 페이지는 서버 연결 실패로 본다", async () => {
  globalThis.fetch = async () => new Response("<html>bad gateway</html>");
  await assert.rejects(requestJson("/test"), failsWith("serverUnreachable"));
});

test("네트워크가 끊기면 offline", async () => {
  globalThis.fetch = async () => {
    throw new TypeError("Failed to fetch");
  };
  await assert.rejects(requestJson("/test"), failsWith("offline"));
});

test("응답이 늦으면 시간 초과", async () => {
  globalThis.fetch = (_url, { signal }) =>
    new Promise((_resolve, reject) =>
      signal.addEventListener("abort", () => reject(signal.reason)),
    );
  await assert.rejects(requestJson("/test", {}, 20), failsWith("requestTimeout"));
});
