import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { JSDOM } from "jsdom";
import { act, createElement } from "react";
import { createServer } from "vite";
import { startApi } from "./helpers.mjs";

const api = await startApi();
const dom = new JSDOM('<div id="root"></div>', {
  url: "http://localhost/",
  pretendToBeVisual: true,
});
const { window } = dom;
const { document } = window;
const realFetch = globalThis.fetch;
let vite, root, createRoot, Home, I18nProvider;

before(async () => {
  // Radix의 포털·포커스와 React 입력 이벤트가 같은 DOM을 사용하도록 함
  for (const key of [
    "window",
    "document",
    "location",
    "history",
    "localStorage",
    "HTMLElement",
    "HTMLInputElement",
    "Node",
    "NodeFilter",
    "MutationObserver",
    "CustomEvent",
    "Event",
    "getComputedStyle",
  ]) {
    globalThis[key] = window[key];
  }
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  window.HTMLElement.prototype.scrollIntoView = () => {};
  window.matchMedia = (media) => Object.assign(new window.EventTarget(), { media, matches: false });
  globalThis.requestAnimationFrame = window.requestAnimationFrame.bind(window);
  globalThis.cancelAnimationFrame = window.cancelAnimationFrame.bind(window);
  // jsdom은 영상을 재생하지 않으므로 브라우저의 재생·정지 이벤트를 대신 보낸다.
  window.HTMLMediaElement.prototype.play = async function () {
    Object.defineProperty(this, "paused", { value: false, configurable: true });
    this.dispatchEvent(new window.Event("play"));
  };
  window.HTMLMediaElement.prototype.pause = function () {
    Object.defineProperty(this, "paused", { value: true, configurable: true });
    this.dispatchEvent(new window.Event("pause"));
  };
  ({ createRoot } = await import("react-dom/client"));
  vite = await createServer({
    configFile: false,
    optimizeDeps: { noDiscovery: true },
    resolve: { alias: { "@": process.cwd() } },
    server: { middlewareMode: true, ws: false, watch: null },
  });
  ({ default: Home } = await vite.ssrLoadModule("/app/page.tsx"));
  ({ I18nProvider } = await vite.ssrLoadModule("/components/i18n.tsx"));
  globalThis.fetch = (url, init) => {
    if (typeof url !== "string" || !url.startsWith("/api/party")) return realFetch(url, init);
    const request = new Request(new URL(url, location.href), init);
    return request.method === "POST" ? api.POST(request) : api.GET(request);
  };
});

afterEach(async () => {
  if (root) await act(() => root.unmount());
  root = null;
  const { loadSavedParties, forgetSavedParty } = await vite.ssrLoadModule("/lib/saved-parties.ts");
  for (const code of Object.keys(loadSavedParties())) forgetSavedParty(code);
  localStorage.clear();
});
after(async () => {
  globalThis.fetch = realFetch;
  window.close();
  await vite?.close();
  await api.close();
});

async function open(path) {
  history.replaceState({}, "", path);
  root = createRoot(document.getElementById("root"));
  await act(() =>
    root.render(createElement(I18nProvider, { initialLocale: "ko" }, createElement(Home))),
  );
}

async function openAsHost(party) {
  localStorage.setItem(
    "ranking-party:parties",
    JSON.stringify({ [party.code]: { partyName: "가람", hostToken: party.host } }),
  );
  await open("/?host=1&room=" + party.code);
}

async function waitFor(selector) {
  for (let attempt = 0; attempt < 100; attempt++) {
    const element = document.querySelector(selector);
    if (element) return element;
    await act(() => delay(20));
  }
  assert.fail(`화면에 나타나지 않음: ${selector}`);
}

async function fill(selector, value) {
  const input = document.querySelector(selector);
  const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), "value").set;
  await act(() => {
    setter.call(input, value);
    const event = input.tagName === "SELECT" ? "change" : "input";
    input.dispatchEvent(new window.Event(event, { bubbles: true }));
  });
}

test("언어 전환 시 게임 이름과 브라우저 탭 제목이 함께 바뀐다", async () => {
  await open("/");
  const english = await waitFor('.language-switch button[lang="en"]');
  await act(() => english.click());
  assert.equal(document.querySelector(".brand").textContent, "Secret Ranking Party");
  assert.equal(document.title, "Secret Ranking Party");
  assert.equal(
    document.querySelector(".github-link").href,
    "https://github.com/neo-lyn/secret-ranking-party",
  );
  await act(() => document.querySelector('.language-switch button[lang="ko"]').click());
  assert.equal(document.title, "순위 정해주는 파티");
});

test("소개 영상은 언어를 바꾸면 새 영상의 재생 상태와 포스터를 사용한다", async (context) => {
  await open("/");
  const video = await waitFor(".hero-video video");
  assert.equal(video.getAttribute("aria-label"), "소개 영상");
  assert.match(video.src, /ko\/promo-ko\.mp4/);
  assert.match(video.poster, /ko\/promo-poster\.jpg/);
  assert.ok(video.muted && video.loop && video.playsInline);
  assert.equal(
    document.querySelector(".hero-video-toggle").getAttribute("aria-label"),
    "영상 멈추기",
  );

  context.mock.method(window.HTMLMediaElement.prototype, "play", async () => {
    throw new window.DOMException("Blocked", "NotAllowedError");
  });
  await act(() => document.querySelector('.language-switch button[lang="en"]').click());
  const english = document.querySelector(".hero-video video");
  assert.match(english.src, /en\/promo-en\.mp4/);
  assert.match(english.poster, /en\/promo-poster\.jpg/);
  assert.equal(english.getAttribute("aria-label"), "Introduction video");
  assert.equal(
    document.querySelector(".hero-video-toggle").getAttribute("aria-label"),
    "Play video",
  );
});

test("소개 영상은 움직임 줄이기를 켜면 멈추고 직접 다시 재생할 수 있다", async (context) => {
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  context.mock.method(window, "matchMedia", (media) => {
    assert.equal(media, motion.media);
    return motion;
  });
  await open("/");
  const toggle = await waitFor(".hero-video-toggle");
  assert.equal(toggle.getAttribute("aria-label"), "영상 멈추기");
  motion.matches = true;
  await act(() => motion.dispatchEvent(new window.Event("change")));
  assert.equal(toggle.getAttribute("aria-label"), "영상 재생");
  await act(() => toggle.click());
  assert.equal(toggle.getAttribute("aria-label"), "영상 멈추기");
  await act(() => document.querySelector('.language-switch button[lang="en"]').click());
  assert.equal(
    document.querySelector(".hero-video-toggle").getAttribute("aria-label"),
    "Play video",
  );
  assert.ok(document.querySelector(".hero-video video").paused);
});

test("소개 영상 재생 요청이 거절되어도 다시 시도할 수 있다", async (context) => {
  await open("/");
  const video = await waitFor(".hero-video video");
  const toggle = document.querySelector(".hero-video-toggle");
  await act(() => toggle.click());
  context.mock.method(
    video,
    "play",
    async () => {
      throw new window.DOMException("Blocked", "NotAllowedError");
    },
    { times: 1 },
  );
  await act(async () => {
    toggle.click();
    await delay(0);
  });
  assert.equal(toggle.getAttribute("aria-label"), "영상 재생");
  await act(() => toggle.click());
  assert.equal(toggle.getAttribute("aria-label"), "영상 멈추기");
});

test("입장 오류는 창을 닫고 파티 만들기를 열면 사라진다", async () => {
  await open("/?join=1");
  await fill("#entry-party", "DEMO00");
  await fill("#entry-name", "가람");
  await act(() => document.querySelector("#entry-name").form.requestSubmit());
  await waitFor('[role="dialog"] [role="alert"]');
  await act(() => document.querySelector(".modal .close").click());
  assert.ok(!document.querySelector(".error-banner"));
  await act(() => document.querySelector(".hero-actions .primary").click());
  await waitFor('[role="dialog"] form');
  assert.ok(!document.querySelector('[role="dialog"] [role="alert"]'));
});

test("자동 조회가 실패했다 복구되어도 진행자의 저장 오류는 유지한다", async (context) => {
  const party = await api.partyWith(["가람"]);
  await openAsHost(party);
  const input = await waitFor("#new-password");
  await fill("#new-password", "    ");
  await act(() => input.form.requestSubmit());
  const original = (await waitFor(".error-banner-text")).textContent;
  assert.match(original, /비밀번호/);
  const refresh = () => window.dispatchEvent(new window.Event("online"));
  context.mock.method(
    globalThis,
    "fetch",
    async () => {
      throw new TypeError("offline");
    },
    { times: 1 },
  );
  await act(async () => {
    refresh();
  });
  assert.match(document.querySelector(".error-banner-text").textContent, /인터넷/);
  const view = await api.get(party.code, { token: party.host });
  context.mock.method(globalThis, "fetch", async () => Response.json(view), { times: 1 });
  await act(async () => {
    refresh();
  });
  assert.equal(document.querySelector(".error-banner-text")?.textContent, original);
});

test("초대 링크에서 닉네임과 공개 범위를 입력 전에 안내한다", async () => {
  const party = await api.partyWith([]);
  await open("/?room=" + party.code);
  const name = await waitFor("#entry-name");
  assert.match(
    document.getElementById(name.getAttribute("aria-describedby"))?.textContent ?? "",
    /실명/,
  );
  assert.match(name.form.textContent, /퀴즈/);
  assert.match(name.form.textContent, /PDF/);
  assert.ok(name.form.querySelector('a[href="/privacy"]'));
  assert.equal(document.querySelector(".delete-party"), null);
});

test("파티 삭제를 취소하거나 확인한 뒤 이 기기의 저장 정보까지 비운다", async () => {
  const party = await api.partyWith([]);
  await api.post("end", { code: party.code }, party.host);
  await openAsHost(party);
  const button = await waitFor(".delete-party");
  await act(() => button.click());
  await act(() => document.querySelector('[role="alertdialog"] .cancel-delete').click());
  assert.equal((await api.get(party.code)).status, 200);
  await act(() => button.click());
  await act(() => document.querySelector('[role="alertdialog"] .confirm-delete').click());
  await waitFor(".empty-state h1");
  assert.equal((await api.get(party.code)).status, 404);
  assert.ok(!localStorage.getItem("ranking-party:parties")?.includes(party.code));
});

test("끝난 방 초대 링크에서 개인 코드로 바로 최종 결과를 본다", async () => {
  const party = await api.partyWith(["참가친구"]);
  assert.equal((await api.post("end", { code: party.code }, party.host)).status, 200);
  await open("/?room=" + party.code);
  const personal = await waitFor("#entry-personal");
  assert.match(personal.form.textContent, /종료 후에는 공개 결과/);
  assert.equal(document.querySelector("#entry-name, #entry-party, .final-standings"), null);
  await fill("#entry-personal", "0000000000");
  await act(() => personal.form.requestSubmit());
  await waitFor('[role="alert"]');
  assert.equal(document.querySelector(".final-standings"), null);
  await fill("#entry-personal", party.players[0].recoveryCode);
  await act(() => personal.form.requestSubmit());
  const scores = await waitFor(".final-standings");
  assert.match(scores.textContent, /참가친구/);
  assert.equal(new URL(location.href).searchParams.get("room"), party.code);
});

for (const wake of ["타이머", "탭 복귀"]) {
  test(`종료된 TV는 오프라인에서도 만료되면 방과 이름을 지운다 (${wake})`, async (t) => {
    const party = await api.partyWith(["만료친구"]);
    const ended = await api.post("end", { code: party.code }, party.host);
    assert.equal(ended.status, 200);
    const deadline = ended.view.expiresAt;
    let now = deadline - 10_000;
    t.mock.method(Date, "now", () => now);
    t.mock.timers.enable({ apis: ["setTimeout", "setInterval"] });
    const fetchParty = globalThis.fetch;
    let requests = 0;
    t.mock.method(globalThis, "fetch", async (url, init) => {
      if (++requests === 1) return fetchParty(url, init);
      throw new TypeError("offline");
    });
    await open(`/?screen=tv&room=${party.code}&key=${party.tvKey}`);
    assert.match((await waitFor(".tv-winners")).textContent, /만료친구/);

    now = deadline - 1;
    if (wake === "타이머") {
      // 기기 시계가 늦어져 예약한 타이머가 만료 직전에 깨어난 경우
      await act(() => t.mock.timers.tick(10_000));
    }
    assert.match(document.querySelector(".tv-stage").textContent, /만료친구/);
    now = deadline;
    await act(() => {
      if (wake === "타이머") t.mock.timers.tick(1);
      else document.dispatchEvent(new window.Event("visibilitychange"));
    });
    const stage = document.querySelector(".tv-stage").textContent;
    assert.doesNotMatch(stage, /만료친구|테스트 파티/);
    assert.ok(!stage.includes(party.code));
    assert.match(stage, /파티를 찾을 수 없습니다/);
    assert.equal(requests, 1);
  });
}

test("진행 중인 방의 TV도 오프라인인 채로 보관 기한이 지나면 방과 이름을 지운다", async (t) => {
  const party = await api.partyWith(["진행중친구"]);
  const deadline = (await api.get(party.code, { token: party.host })).expiresAt;
  let now = deadline - 10_000;
  t.mock.method(Date, "now", () => now);
  const fetchParty = globalThis.fetch;
  let requests = 0;
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (++requests === 1) return fetchParty(url, init);
    throw new TypeError("offline");
  });
  await open(`/?screen=tv&room=${party.code}&key=${party.tvKey}`);
  assert.match((await waitFor(".tv-lobby-members")).textContent, /진행중친구/);

  now = deadline;
  await act(() => document.dispatchEvent(new window.Event("visibilitychange")));
  const stage = document.querySelector(".tv-stage").textContent;
  assert.match(stage, /파티를 찾을 수 없습니다/);
  assert.doesNotMatch(stage, /진행중친구|테스트 파티/);
  assert.ok(!stage.includes(party.code));
});

test("끝난 방의 결과를 보던 참가자 화면도 보관 기한이 지나면 지우고 저장 정보도 정리한다", async (t) => {
  const party = await api.partyWith(["결과친구"]);
  const [player] = party.players;
  const ended = await api.post("end", { code: party.code }, party.host);
  const deadline = ended.view.expiresAt;
  let now = deadline - 10_000;
  t.mock.method(Date, "now", () => now);
  const fetchParty = globalThis.fetch;
  let requests = 0;
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (++requests === 1) return fetchParty(url, init);
    throw new TypeError("offline");
  });
  const storageKey = "ranking-party:parties";
  localStorage.setItem(
    storageKey,
    JSON.stringify({ [party.code]: { partyName: "테스트 파티", playerToken: player.token } }),
  );
  await open("/?room=" + party.code);
  assert.match((await waitFor(".final-standings")).textContent, /결과친구/);

  now = deadline;
  await act(() => document.dispatchEvent(new window.Event("visibilitychange")));
  const page = document.querySelector("#root").textContent;
  assert.match(page, /파티를 찾을 수 없습니다/);
  assert.doesNotMatch(page, /결과친구/);
  assert.ok(!Object.hasOwn(JSON.parse(localStorage.getItem(storageKey)), party.code));
});

test("진행 중인 TV는 연결이 끊겨도 화면을 유지하고, 방이 사라지면 이름과 코드를 지운다", async (t) => {
  const party = await api.partyWith(["유지친구"]);
  t.mock.timers.enable({ apis: ["setInterval"] });
  const fetchParty = globalThis.fetch;
  let requests = 0;
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (++requests === 2) throw new TypeError("offline");
    return fetchParty(url, init);
  });
  await open(`/?screen=tv&room=${party.code}&key=${party.tvKey}`);
  assert.match((await waitFor(".tv-lobby-members")).textContent, /유지친구/);

  // 일시적인 연결 끊김: 안내만 띄우고 지난 화면은 유지
  await act(() => t.mock.timers.tick(2000));
  await waitFor('.tv-error[role="alert"]');
  assert.match(document.querySelector(".tv-stage").textContent, /유지친구/);

  // 방이 지워진 뒤의 응답: 이름·방 이름·코드를 모두 지우고 폴링을 멈춤
  await api.DB.prepare("DELETE FROM parties WHERE code = ?").bind(party.code).run();
  await act(() => t.mock.timers.tick(2000));
  await waitFor(".tv-center");
  const stage = document.querySelector(".tv-stage").textContent;
  assert.match(stage, /파티를 찾을 수 없습니다/);
  assert.doesNotMatch(stage, /유지친구|테스트 파티/);
  assert.ok(!stage.includes(party.code));
  const requestsWhenGone = requests;
  await act(() => t.mock.timers.tick(10_000));
  assert.equal(requests, requestsWhenGone);
});

test("코드로 참여하다 강퇴 응답을 받으면 해당 방의 복귀 배너만 사라진다", async () => {
  const party = await api.partyWith(["가람"]);
  const [player] = party.players;
  assert.equal(
    (await api.post("kick", { code: party.code, memberId: player.view.memberId }, party.host))
      .status,
    200,
  );
  const storageKey = "ranking-party:parties";
  localStorage.setItem(
    storageKey,
    JSON.stringify({
      123456: { partyName: "다른 모임", playerToken: "other-session" },
      [party.code]: { partyName: "이전 모임", playerToken: player.token },
    }),
  );
  await open("/");
  assert.match((await waitFor(".return-banner")).textContent, /이전 모임/);
  await act(() => document.querySelector(".hero-actions .secondary").click());
  await fill("#entry-party", party.code.toLowerCase());
  await fill("#entry-name", "가람");
  await act(() => document.querySelector("#entry-name").form.requestSubmit());
  const error = await waitFor('[role="dialog"] [role="alert"]');
  assert.match(error.textContent, /내보낸 파티/);
  await act(() => document.querySelector('[role="dialog"] .close').click());
  assert.match(document.querySelector(".return-banner").textContent, /다른 모임/);
  const saved = JSON.parse(localStorage.getItem(storageKey));
  assert.equal(saved[party.code].kicked, true);
  assert.equal(saved[party.code].playerToken, player.token);
  assert.equal(saved["123456"].kicked, undefined);
});

test("첫 입장과 개인 코드 복귀 모두 입력한 방의 저장 토큰을 보낸다", async (t) => {
  localStorage.setItem(
    "ranking-party:parties",
    JSON.stringify({
      ABC234: { partyName: "가람", hostToken: "saved-host" },
      DEF567: { partyName: "나래", playerToken: "saved-player", hostToken: "other-host" },
    }),
  );
  const requests = [];
  t.mock.method(globalThis, "fetch", async (_url, init) => {
    const { action, code } = JSON.parse(init.body);
    requests.push([action, code, new Headers(init.headers).get("X-Party-Token")]);
    return Response.json({ error: "busyRetry" }, { status: 409 });
  });
  await open("/?join=1");
  await fill("#entry-name", "다온");
  for (const code of ["ABC234", "DEF567"]) {
    await fill("#entry-party", code);
    await act(() => document.querySelector(".join-tabs button:first-child").click());
    await act(() => document.querySelector("#entry-party").form.requestSubmit());
    await act(() => document.querySelector(".join-tabs button:last-child").click());
    await fill("#entry-personal", "1234567890");
    await act(() => document.querySelector("#entry-party").form.requestSubmit());
  }
  assert.deepEqual(requests, [
    ["join", "ABC234", "saved-host"],
    ["resume", "ABC234", "saved-host"],
    ["join", "DEF567", "saved-player"],
    ["resume", "DEF567", "saved-player"],
  ]);
});

test("진행을 넘긴 뒤 코드로 다시 입장하면 저장한 신원과 개인 코드가 참가자 칸으로 옮겨진다", async () => {
  const party = await api.partyWith(["하람"]);
  const transferred = await api.post(
    "handOverHost",
    { code: party.code, memberId: party.players[0].view.memberId },
    party.host,
  );
  assert.equal(transferred.status, 200);
  const storageKey = "ranking-party:parties";
  localStorage.setItem(
    storageKey,
    JSON.stringify({
      [party.code]: { partyName: "가람", hostToken: party.host, hostPersonalCode: party.hostCode },
    }),
  );
  await open("/?join=1");
  await fill("#entry-party", party.code);
  await fill("#entry-name", "진행자");
  await act(() => document.querySelector("#entry-party").form.requestSubmit());
  await waitFor(".room-grid");
  const saved = JSON.parse(localStorage.getItem(storageKey))[party.code];
  assert.equal(saved.hostToken, undefined);
  assert.equal(saved.playerToken, party.host);
  assert.equal(saved.playerPersonalCode, party.hostCode);
});

test("참여하지 않은 채 진행을 넘긴 예전 진행자가 코드로 새로 들어오면 무효가 된 진행자 칸을 지운다", async () => {
  const party = await api.partyWith(["하람"], { hostPlays: false });
  const transferred = await api.post(
    "handOverHost",
    { code: party.code, memberId: party.players[0].view.memberId },
    party.host,
  );
  assert.equal(transferred.status, 200);
  const storageKey = "ranking-party:parties";
  localStorage.setItem(
    storageKey,
    JSON.stringify({
      [party.code]: { partyName: "가람", hostToken: party.host, hostPersonalCode: party.hostCode },
    }),
  );
  await open("/?join=1");
  await fill("#entry-party", party.code);
  await fill("#entry-name", "예전진행자");
  await act(() => document.querySelector("#entry-party").form.requestSubmit());
  await waitFor(".room-grid");
  const saved = JSON.parse(localStorage.getItem(storageKey))[party.code];
  assert.equal(saved.hostToken, undefined);
  assert.equal(saved.hostPersonalCode, undefined);
  assert.ok(saved.playerToken && saved.playerToken !== party.host);

  // 진행자일 때 북마크해 둔 링크로 열어도 새 참가자 신원으로 이어짐
  await act(() => root.unmount());
  await open(`/?host=1&room=${party.code}`);
  await waitFor(".room-grid");
  assert.equal(document.querySelector("#entry-name"), null);
});

test("방 코드를 바꾸면 이전 방의 비밀번호와 안내를 지우고 새 방에 입장한다", async (t) => {
  const locked = await api.partyWith([], { password: "closed" });
  const unlocked = await api.partyWith([]);
  const fetchParty = globalThis.fetch;
  const entries = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (init.method === "POST") entries.push(JSON.parse(init.body));
    return fetchParty(url, init);
  });
  await open("/?join=1");
  await fill("#entry-party", locked.code);
  await fill("#entry-name", "가온");
  const form = document.querySelector("#entry-name").form;
  await act(() => form.requestSubmit());
  await waitFor("#entry-password");
  await fill("#entry-password", "previous");
  await fill("#entry-party", unlocked.code);
  assert.ok(!document.querySelector('#entry-password, [role="dialog"] [role="alert"]'));
  assert.ok(document.querySelector(".join-tabs").getAttribute("aria-label"));
  await act(() => form.requestSubmit());
  await waitFor(".room-main .room-grid");
  assert.equal(entries.at(-1).code, unlocked.code);
  assert.equal(entries.at(-1).password, "");
});

test("입장 요청의 응답을 기다리는 동안 방 코드는 고정한다", async (t) => {
  const reply = Promise.withResolvers();
  t.mock.method(globalThis, "fetch", () => reply.promise);
  await open("/?join=1");
  await fill("#entry-party", "ABC234");
  await fill("#entry-name", "가온");
  const input = document.querySelector("#entry-party");
  await act(() => input.form.requestSubmit());
  try {
    assert.ok(input.readOnly || input.disabled);
  } finally {
    await act(() => reply.resolve(Response.json({ error: "passwordRequired" }, { status: 400 })));
  }
  await waitFor("#entry-password");
  assert.ok(!input.readOnly && !input.disabled);
});

test("질문을 편집하거나 저장하는 중에는 지난 결과로 이동하지 않는다", async () => {
  const party = await api.partyWith(["가람"]);
  await api.queue(party, [{ title: "첫 질문", type: "people" }]);
  const roundId = await api.startNext(party);
  const round = { code: party.code, roundId };
  await api.post("vote", { ...round, answer: "가람" }, party.host);
  await api.post("lock", round, party.host);
  await api.post("startGuess", { ...round, quizMode: "answer", target: 1 }, party.host);
  await api.post("reveal", round, party.host);
  await openAsHost(party);
  const historyButton = await waitFor(".main-column > .button.secondary");
  assert.equal(historyButton.disabled, false);
  await act(() => document.querySelector(".add-question").click());
  await fill("#question-title", "다음 질문");
  assert.equal(historyButton.disabled, true);
  await act(() => document.querySelector("#question-title").form.requestSubmit());
  assert.equal(historyButton.disabled, true);
  await waitFor(".main-column > .button.secondary:enabled");
  const stored = await api.get(party.code, { token: party.host });
  assert.equal(stored.queue[0].title, "다음 질문");
});

test("질문 50개를 넘겨도 초안을 유지하고 빈자리가 생기면 다시 저장한다", async () => {
  const party = await api.partyWith(["가람"]);
  await api.queue(
    party,
    Array.from({ length: 50 }, (_, index) => ({
      title: `질문 ${index + 1}`,
      type: "people",
    })),
  );
  await openAsHost(party);
  const add = await waitFor(".add-question");
  await act(() => add.click());
  await fill("#question-title", "새 초안");
  const form = document.querySelector("#question-title").form;
  await act(() => form.requestSubmit());
  assert.equal(document.querySelector("#question-title")?.value, "새 초안");
  assert.match(document.querySelector(".queue-editor [role=alert]").textContent, /50/);
  await act(() => document.querySelector(".queue-item-actions button:last-child").click());
  await act(() => form.requestSubmit());
  assert.equal(document.querySelector(".queue-list li:last-child strong").textContent, "새 초안");
});

test("질문을 고치는 중에는 편집 대상 삭제·교체와 다른 초안 열기를 막는다", async () => {
  const party = await api.partyWith(["가람"]);
  await api.queue(
    party,
    ["첫째", "둘째"].map((title) => ({ title, type: "people" })),
  );
  await openAsHost(party);
  const question = await waitFor(".queue-item-content");
  await act(() => question.click());
  await fill("#question-title", "남길 초안");
  await act(() => document.querySelector(".queue-item-actions button:last-child").click());
  assert.equal(document.querySelectorAll(".queue-list li").length, 2);
  assert.ok(document.querySelector("#question-file").disabled);
  await act(() => document.querySelector(".queue-list li:last-child .queue-item-content").click());
  assert.equal(document.querySelector("#question-title").value, "남길 초안");
});

test("CSV를 읽는 동안 추가한 질문을 뒤늦게 도착한 파일로 덮지 않는다", async () => {
  const party = await api.partyWith(["가람"]);
  await openAsHost(party);
  const input = await waitFor("#question-file");
  const file = Promise.withResolvers();
  Object.defineProperty(input, "files", {
    value: [{ name: "questions.csv", size: 100, arrayBuffer: () => file.promise }],
  });
  await act(() => input.dispatchEvent(new window.Event("change", { bubbles: true })));
  const suggested = document.querySelector(".preset-chips button");
  const title = suggested.querySelector("span").textContent;
  await act(() => suggested.click());
  const csv =
    "question,answer_type,choices,quiz,place,person,reason_required\nTest,people,,later,1,,no";
  await act(async () => {
    file.resolve(new TextEncoder().encode(csv));
  });
  assert.equal(document.querySelector(".queue-list strong")?.textContent, title);
  assert.ok(document.querySelector(".queue-editor [role=alert]"));
});

test("등수를 지우고 퀴즈 유형을 바꾸면 숨겨진 등수가 저장을 막지 않는다", async () => {
  const party = await api.partyWith(["가람"]);
  await openAsHost(party);
  const add = await waitFor(".add-question");
  await act(() => add.click());
  await fill("#question-title", "퀴즈 변경");
  await fill(".quiz-fields select", "answer");
  await fill(".quiz-fields input", "");
  await fill(".quiz-fields select", "rank");
  await fill(".quiz-fields label:nth-child(2) select", "가람");
  await act(() => document.querySelector("#question-title").form.requestSubmit());
  assert.equal(document.querySelector(".queue-item-content strong")?.textContent, "퀴즈 변경");
});

test("TV 최종 결과에서 공동 1위가 9명이어도 모두 표시한다", async (context) => {
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  context.mock.method(window, "matchMedia", () => motion);
  const scores = Array.from({ length: 9 }, (_, index) => ({
    id: String(index),
    name: `친구${index + 1}`,
    score: 1,
  }));
  context.mock.method(globalThis, "fetch", async () =>
    Response.json({
      code: "ABC234",
      name: "공동 순위",
      role: "screen",
      ended: true,
      scores,
      round: { phase: "reveal" },
      expiresAt: Date.now() + 60000,
    }),
  );
  await open("/?screen=tv&room=ABC234&key=test");
  const winners = await waitFor(".tv-winners");
  assert.equal(document.querySelectorAll(".tv-winners .is-first").length, 9);
  motion.matches = true;
  motion.dispatchEvent(new window.Event("change"));
  assert.equal(winners.style.overflowY, "auto");
});

test("체험판 초대 링크는 체험 참가자 화면으로 연결한다", async (context) => {
  const { default: Demo } = await vite.ssrLoadModule("/app/demo/page.tsx");
  history.replaceState({}, "", "/demo?view=host&stage=lobby");
  root = createRoot(document.getElementById("root"));
  await act(() =>
    root.render(createElement(I18nProvider, { initialLocale: "ko" }, createElement(Demo))),
  );
  const copy = await waitFor(".host-setup .setup-steps button");
  let copied;
  const clipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: {
      async writeText(text) {
        copied = text;
      },
    },
  });
  context.after(() => {
    if (clipboard) Object.defineProperty(navigator, "clipboard", clipboard);
    else delete navigator.clipboard;
  });
  await act(async () => {
    copy.click();
  });
  const url = new URL(copied);
  assert.equal(url.pathname, "/demo");
  assert.equal(url.searchParams.get("view"), "player");
  assert.equal(url.searchParams.get("stage"), "lobby");
});

test("진행자 비밀번호 설정은 길이를 안내하고 삭제는 빈 입력으로도 가능하다", async () => {
  const party = await api.partyWith([], { password: "closed" });
  await openAsHost(party);
  const input = await waitFor("#new-password");
  assert.equal(input.minLength, 4);
  assert.equal(input.maxLength, 20);
  assert.match(input.placeholder, /4.*20/);
  await act(() => document.querySelector(".password-panel .quiet-link").click());
  await waitFor(".password-panel:not(.is-locked)");
  assert.equal((await api.get(party.code, { token: party.host })).hasPassword, false);
});

test("내보내기 창은 서버 오류를 안에 표시하고 닫힐 때 알맞은 곳으로 포커스를 돌린다", async () => {
  const party = await api.partyWith(["하람"], { password: "closed" });
  await openAsHost(party);
  const opener = await waitFor(".kick-button");
  await act(() => opener.click());
  await waitFor("#kick-new-password");
  await act(() => {
    document.activeElement.dispatchEvent(
      new window.KeyboardEvent("keydown", {
        key: "Escape",
        bubbles: true,
      }),
    );
  });
  await waitFor(".kick-button:focus");
  assert.ok(document.activeElement === opener);

  await act(() => opener.click());
  const input = await waitFor("#kick-new-password");
  await fill("#kick-new-password", "    ");
  await act(() => input.form.requestSubmit());
  const error = await waitFor('.kick-dialog [role="alert"]');
  assert.match(error.textContent, /비밀번호.*4.*20/);
  assert.ok(opener.isConnected);
  await fill("#kick-new-password", "updated");
  await act(() => input.form.requestSubmit());
  await waitFor(".members-panel h2:focus");
  assert.ok(!opener.isConnected);
  assert.ok(!document.querySelector(".kick-dialog"));
});
