import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } from "pdf-lib";
import { load } from "./helpers.mjs";

const { buildPartyPdf } = await load("lib/report.ts");
const { demoAtStage, DEMO_ME } = await load("lib/party/demo.ts");
const { partyView } = await load("lib/party/view.ts");

const fonts = {
  regular: new Uint8Array(readFileSync("public/fonts/NanumGothic-Regular.otf")),
  bold: new Uint8Array(readFileSync("public/fonts/NanumGothic-ExtraBold.otf")),
  emoji: new Uint8Array(readFileSync("public/fonts/NotoEmoji.ttf")),
};

function demoView(locale) {
  return partyView(
    demoAtStage("finished", locale),
    { role: "host", memberId: DEMO_ME },
    { code: "DEMO00", expiresAt: Date.now(), includeHistory: true },
  );
}

// 넣은 CFF 글꼴들의 머리글 (major, minor, hdrSize, offSize)
function cffHeaders(pdf) {
  return pdf.context
    .enumerateIndirectObjects()
    .map(([, object]) => object)
    .filter(
      (object) =>
        object instanceof PDFRawStream &&
        object.dict.get(PDFName.of("Subtype")) === PDFName.of("CIDFontType0C"),
    )
    .map((stream) => [...decodePDFRawStream(stream).decode().slice(0, 4)]);
}

function pageContents(pdf, page) {
  const contents = page.node.Contents();
  const streams = contents.asArray ? contents.asArray() : [contents];
  return streams
    .map((ref) => pdf.context.lookup(ref))
    .map((stream) => new TextDecoder().decode(decodePDFRawStream(stream).decode()))
    .join("\n");
}

describe("결과 PDF", () => {
  for (const locale of ["ko", "en"]) {
    test(`${locale}: 표지 + 질문마다 한 페이지`, async () => {
      const party = demoAtStage("finished", locale);
      // 이모지(조합·국기 포함)와 글꼴에 없는 문자가 섞여도 만들어짐
      party.rounds.at(-1).reasons["demo-0"] = "최고 🎉";
      party.rounds.at(-1).reasons["demo-1"] = "👨‍👩‍👧 🇰🇷 1️⃣ ❤️ ภาษาไทย";
      party.members[0].name = "🔥🔥";
      const view = partyView(
        party,
        { role: "host", memberId: DEMO_ME },
        { code: "DEMO00", expiresAt: Date.now(), includeHistory: true },
      );
      const bytes = await buildPartyPdf(view, locale, fonts);
      const pdf = await PDFDocument.load(bytes);
      assert.equal(pdf.getPageCount(), 1 + view.history.length);
      // 글꼴은 쓰는 글자만 넣어서 작게 유지
      assert.ok(bytes.length < 300_000);
    });
  }

  test("넣은 CFF 글꼴의 머리글이 올발라서 엄격한 뷰어(Poppler)도 읽는다", async () => {
    const pdf = await PDFDocument.load(await buildPartyPdf(demoView("ko"), "ko", fonts));
    const headers = cffHeaders(pdf);
    assert.equal(headers.length, 2, "보통·굵게");
    for (const [major, , hdrSize, offSize] of headers) {
      assert.equal(major, 1);
      assert.equal(hdrSize, 4);
      assert(offSize >= 1 && offSize <= 4, `offSize ${offSize}`);
    }
  });

  test("점수표에서 점수가 있는 공동 1등만 행·배지·이름을 강조한다", async () => {
    const view = demoView("ko");
    view.history = [];
    for (const [scores, winners] of [
      [[0, 0, 0], 0],
      [[2, 2, 0], 2],
    ]) {
      view.scores = view.scores.slice(0, 3).map((row, i) => ({ ...row, score: scores[i] }));
      const pdf = await PDFDocument.load(await buildPartyPdf(view, "ko", fonts));
      const cover = pageContents(pdf, pdf.getPages()[0]);
      // 표지의 연파랑 행 배경, 파랑 원형 배지, 11.5pt 굵은 참가자 이름
      assert.equal([...cover.matchAll(/0\.914 0\.933 0\.996 rg/g)].length, winners, "행 배경");
      assert.equal([...cover.matchAll(/0\.157 0\.329 0\.929 rg\n0 w/g)].length, winners, "배지");
      assert.equal([...cover.matchAll(/ExtraBold-\d+ 11\.5 Tf/g)].length, winners, "이름");
    }
  });

  test("긴 공동 정답이 많아도 페이지 밖으로 나가지 않는다", async () => {
    const view = demoView("ko");
    const answers = Array.from({ length: 40 }, (_, index) =>
      `${index + 1}번 답 `.repeat(12).trim(),
    );
    const [round] = view.history;
    view.history = [
      {
        ...round,
        quizMode: "answer",
        target: 1,
        scored: true,
        answers,
        rankings: answers.map((answer) => ({ answer, votes: 1, rank: 1 })),
        reasons: [],
      },
    ];
    const pdf = await PDFDocument.load(await buildPartyPdf(view, "ko", fonts));
    assert(pdf.getPageCount() > 3, "여러 장으로 나뉨");
    for (const page of pdf.getPages()) {
      const text = pageContents(pdf, page);
      const positions = [...text.matchAll(/(-?[\d.]+) (-?[\d.]+) Tm/g)].map((match) =>
        Number(match[2]),
      );
      assert(positions.length > 0);
      // 바닥글(32)보다 아래나 페이지 위로 나간 글자가 없어야 함
      assert(
        positions.every((y) => y >= 32 && y <= 842),
        `y: ${Math.min(...positions)}`,
      );
    }
  });
});
