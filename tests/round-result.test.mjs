import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

test("본인 퀴즈 정답 공개 때 대상자에게만 이번 퀴즈를 쉬었다고 표시한다", async (context) => {
  const vite = await createServer({
    configFile: false,
    optimizeDeps: { noDiscovery: true },
    resolve: { alias: { "@": process.cwd() } },
    server: { middlewareMode: true, ws: false, watch: null },
  });
  context.after(() => vite.close());
  const { RoundResult } = await vite.ssrLoadModule("/components/room/RoundResult.tsx");
  const { I18nProvider } = await vite.ssrLoadModule("/components/i18n.tsx");
  const round = {
    title: "누가 요리를 잘할까?",
    phase: "reveal",
    quizMode: "voter",
    targetPerson: "가람",
    scored: true,
    myGuess: null,
    answers: ["보람"],
    rankings: [{ rank: 1, answer: "보람", votes: 1 }],
    voteCount: 1,
    reasons: [],
  };
  const render = (sittingOut) =>
    renderToStaticMarkup(
      createElement(
        I18nProvider,
        { initialLocale: "ko" },
        createElement(RoundResult, { round: { ...round, sittingOut }, isPlayer: true }),
      ),
    );
  assert.match(render(true), /이번 퀴즈는 내 선택에 관한 문제이므로 쉽니다/);
  assert.match(render(false), /이번 퀴즈에는 예상을 제출하지 않았습니다/);
});
