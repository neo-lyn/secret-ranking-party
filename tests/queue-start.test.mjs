import assert from "node:assert/strict";
import { test } from "node:test";
import { JSDOM } from "jsdom";
import { act, createElement } from "react";
import { createServer } from "vite";
import { startApi } from "./helpers.mjs";

test(
  "열린 질문 초안은 다른 기기의 순서 변경 후 시작과 덮어쓰기를 막는다",
  { timeout: 15000 },
  async (t) => {
    const api = await startApi();
    const party = await api.partyWith(["가람"]);
    const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost/" });
    const { window } = dom;
    const { document } = window;
    for (const name of ["window", "document", "location", "HTMLElement", "localStorage"]) {
      globalThis[name] = window[name];
    }
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    const vite = await createServer({
      configFile: false,
      optimizeDeps: { noDiscovery: true },
      resolve: { alias: { "@": process.cwd() } },
      server: { middlewareMode: true, ws: false, watch: null },
    });
    const { createRoot } = await import("react-dom/client");
    const root = createRoot(document.getElementById("root"));
    t.after(async () => {
      await act(() => root.unmount());
      await vite.close();
      window.close();
      await api.close();
    });
    const { PartyRoom } = await vite.ssrLoadModule("/components/room/PartyRoom.tsx");
    const { I18nProvider } = await vite.ssrLoadModule("/components/i18n.tsx");
    const saveReply = Promise.withResolvers();
    const startReply = Promise.withResolvers();
    async function send(body) {
      const result = await api.post(body.action, { ...body, code: party.code }, party.host);
      if (body.action === "saveQueue") saveReply.resolve(result);
      if (body.action === "startNext") startReply.resolve(result);
      return result.status === 200;
    }
    async function refresh() {
      const view = await api.get(party.code, { token: party.host });
      await act(() =>
        root.render(
          createElement(
            I18nProvider,
            { initialLocale: "ko" },
            createElement(PartyRoom, {
              view,
              invite: "http://localhost/",
              busy: false,
              error: null,
              act: send,
              onShowHistory() {},
            }),
          ),
        ),
      );
    }
    const questions = ["질문 A", "질문 B"].map((title) => ({
      title,
      type: "people",
      options: [],
      quizMode: "later",
      target: 1,
    }));
    const original = await api.queue(party, questions);
    assert.equal(original.status, 200);
    await refresh();
    const find = (selector) => document.querySelector(selector);
    const start = () => find(".host-setup .button.primary");
    assert.equal(start().disabled, false);
    await act(() => find(".queue-item-content").click());
    const input = find("#question-title");
    await act(() => {
      Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value").set.call(
        input,
        "내 초안",
      );
      input.dispatchEvent(new window.Event("input", { bubbles: true }));
    });
    assert.equal((await api.queue(party, original.view.queue.toReversed())).status, 200);
    await refresh();
    assert.equal(find("#question-title").value, "내 초안");
    assert.equal(find(".queue-item-content strong").textContent, "질문 A");
    assert.equal(start().disabled, true);
    await act(() => start().click());
    assert.equal((await api.get(party.code, { token: party.host })).round, null);

    await act(() => input.form.requestSubmit());
    await act(async () => {
      const result = await saveReply.promise;
      assert.equal(result.error, "queueChanged");
    });
    assert.equal(start().disabled, true);
    assert.equal(find(".queue-item-content strong").textContent, "내 초안");
    await act(() => find(".queue-editor [role=alert] button:last-child").click());
    assert.equal(find(".queue-item-content strong").textContent, "질문 B");
    assert.equal(start().disabled, false);
    await act(() => start().click());
    const started = await startReply.promise;
    assert.equal(started.status, 200);
    assert.equal(started.view.round.title, "질문 B");
  },
);
