import fontkit from "@pdf-lib/fontkit";
import type { Font as EmojiFont } from "@pdf-lib/fontkit";
import { PDFDocument, rgb, type PDFFont, type PDFPage, type RGB } from "pdf-lib";
import { translate, type Locale, type Translate } from "./i18n";
import { quizQuestion, revealedAnswerText } from "./i18n/quiz-text";
import { withSharedRanks } from "./party/rules";
import type { PartyView, RoundView } from "./party/view";

// A4 (PDF 포인트)
const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN = 48;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;
const CONTENT_TOP = PAGE_HEIGHT - 104;
const CONTENT_BOTTOM = 64;

// 화면과 같은 색 (app/globals.css)
const INK = rgb(0.125, 0.161, 0.263);
const BLUE = rgb(0.157, 0.329, 0.929);
const MUTED = rgb(0.408, 0.439, 0.525);
const LINE = rgb(0.882, 0.894, 0.929);
const PALE = rgb(0.957, 0.965, 0.984);
const BLUE_SOFT = rgb(0.725, 0.776, 0.98);
const BLUE_TINT = rgb(0.914, 0.933, 0.996);
const YELLOW = rgb(1, 0.851, 0.396);
const YELLOW_TINT = rgb(1, 0.973, 0.878);
const PINK = rgb(0.961, 0.725, 0.816);
const WHITE = rgb(1, 1, 1);

type Fonts = { regular: PDFFont; bold: PDFFont; emoji: EmojiFont; emojiBold: EmojiFont };
type TextStyle = { size: number; color?: RGB; bold?: boolean };
// 같은 글꼴로 그리는 연속된 글자
type TextRun = { text: string; emoji: boolean };
// fontkit 경로 명령과 가변 글꼴 (타입 정의에는 빠져 있음)
type PathCommand = { command: string; args: number[] };
type VariableFont = { getVariation(settings: Record<string, number>): EmojiFont };

// @pdf-lib/fontkit 1.1.1은 CFF subset 머리글의 offSize를 0으로 씀 (원래 1~4)
// Poppler 같은 엄격한 뷰어는 이 글꼴을 거부해 한글이 네모로 보임 → 값을 채운 fontkit을 pdf-lib에 넘김
const cffSafeFontkit = {
  create(data: Uint8Array, postscriptName?: string) {
    const font = fontkit.create(data, postscriptName);
    // subset 머리글의 offSize는 이 값(cff.length)으로 쓰임
    const cff = (font as unknown as { "CFF "?: { length?: number } })["CFF "];
    if (cff) cff.length = 4;
    return font;
  },
};

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });
function splitGraphemes(text: string) {
  return Array.from(graphemes.segment(text), (part) => part.segment);
}

// 이모지 글리프를 PDF 경로로 (글꼴 좌표는 위가 +, SVG 경로는 아래가 +)
function glyphToSvgPath(commands: PathCommand[]) {
  const letter: Record<string, string> = {
    moveTo: "M",
    lineTo: "L",
    quadraticCurveTo: "Q",
    bezierCurveTo: "C",
    closePath: "Z",
  };
  return commands
    .map(({ command, args }) => {
      const points = args.map((value, index) => (index % 2 ? -value : value));
      return `${letter[command]} ${points.join(" ")}`;
    })
    .join(" ");
}

// 왼쪽 위 (x, top) 기준 둥근 사각형 경로
function roundedRect(width: number, height: number, radius: number) {
  const corner = Math.min(radius, width / 2, height / 2);
  return [
    `M ${corner} 0 H ${width - corner} A ${corner} ${corner} 0 0 1 ${width} ${corner}`,
    `V ${height - corner} A ${corner} ${corner} 0 0 1 ${width - corner} ${height}`,
    `H ${corner} A ${corner} ${corner} 0 0 1 0 ${height - corner} V ${corner} A ${corner} ${corner} 0 0 1 ${corner} 0 Z`,
  ].join(" ");
}

// 위에서 아래로 배치, 자리가 모자라면 새 페이지
class ReportWriter {
  private page!: PDFPage;
  private y = 0;
  private section = "";
  // 다음 장으로 넘어갈 때 맨 위에 보일 '이어서' 안내
  private continued = "";
  private readonly supported: Set<number>;

  constructor(
    private readonly pdf: PDFDocument,
    private readonly fonts: Fonts,
    private readonly appName: string,
    private readonly unprintable: string,
  ) {
    this.supported = new Set(fonts.regular.getCharacterSet());
  }

  get top() {
    return this.y;
  }

  // 본문 글꼴 조각과 이모지 조각으로 나눔. 어느 쪽에도 없는 글자는 뺌
  private runs(text: string): TextRun[] {
    const runs: TextRun[] = [];
    for (const part of splitGraphemes(text)) {
      const codePoints = Array.from(part, (char) => char.codePointAt(0)!);
      let emoji: boolean;
      if (/^\s+$/.test(part) || codePoints.every((code) => this.supported.has(code))) emoji = false;
      else if (this.fonts.emoji.hasGlyphForCodePoint(codePoints[0])) emoji = true;
      else continue;
      const last = runs.at(-1);
      if (last && last.emoji === emoji) last.text += part;
      else runs.push({ text: part, emoji });
    }
    return runs;
  }

  // 그릴 수 없는 글자는 빼고 공백 정리. 남는 게 없으면 '(표시할 수 없는 글자)'
  clean(text: string) {
    const kept = this.runs(text)
      .map((run) => run.text)
      .join("")
      .replace(/\s+/g, " ")
      .trim();
    if (text.trim() && !kept) return this.unprintable;
    return kept;
  }

  width(text: string, style: TextStyle) {
    const font = this.font(style);
    let width = 0;
    for (const run of this.runs(text)) {
      if (run.emoji) width += this.emojiWidth(run.text, style);
      else width += font.widthOfTextAtSize(run.text, style.size);
    }
    return width;
  }

  // 단어 단위 줄바꿈. 한 단어가 너무 길면 글자 단위로
  wrap(text: string, style: TextStyle, maxWidth: number) {
    const lines: string[] = [];
    for (const paragraph of text.split("\n")) {
      let line = "";
      for (const word of this.clean(paragraph).split(" ")) {
        const candidate = line ? `${line} ${word}` : word;
        if (this.width(candidate, style) <= maxWidth) {
          line = candidate;
          continue;
        }
        if (line) lines.push(line);
        line = "";
        for (const part of splitGraphemes(word)) {
          if (line && this.width(line + part, style) > maxWidth) {
            lines.push(line);
            line = part;
          } else line += part;
        }
      }
      lines.push(line);
    }
    return lines;
  }

  // 한 줄에 안 들어가면 말줄임
  fit(text: string, style: TextStyle, maxWidth: number) {
    const cleaned = this.clean(text);
    if (this.width(cleaned, style) <= maxWidth) return cleaned;
    const parts = splitGraphemes(cleaned);
    while (parts.length && this.width(`${parts.join("")}…`, style) > maxWidth) parts.pop();
    return `${parts.join("").trimEnd()}…`;
  }

  draw(text: string, x: number, baseline: number, style: TextStyle) {
    const color = style.color ?? INK;
    let left = x;
    for (const run of this.runs(this.clean(text))) {
      if (run.emoji) {
        left += this.drawEmoji(run.text, left, baseline, style, color);
        continue;
      }
      const font = this.font(style);
      this.page.drawText(run.text, { x: left, y: baseline, size: style.size, font, color });
      left += font.widthOfTextAtSize(run.text, style.size);
    }
  }

  drawRight(text: string, right: number, baseline: number, style: TextStyle) {
    this.draw(text, right - this.width(text, style), baseline, style);
  }

  drawCentered(text: string, center: number, baseline: number, style: TextStyle) {
    this.draw(text, center - this.width(text, style) / 2, baseline, style);
  }

  private emojiFont(style: TextStyle) {
    return style.bold ? this.fonts.emojiBold : this.fonts.emoji;
  }

  private emojiWidth(text: string, style: TextStyle) {
    const font = this.emojiFont(style);
    const { positions } = font.layout(text);
    const advance = positions.reduce((sum, position) => sum + position.xAdvance, 0);
    return (advance * style.size) / font.unitsPerEm;
  }

  // 이모지는 글꼴을 넣지 않고 모양을 경로로 그림 (TTF subset 문제 회피, 용량 작게)
  private drawEmoji(text: string, x: number, baseline: number, style: TextStyle, color: RGB) {
    const font = this.emojiFont(style);
    const scale = style.size / font.unitsPerEm;
    const { glyphs, positions } = font.layout(text);
    let left = x;
    glyphs.forEach((glyph, index) => {
      const commands = (glyph.path as unknown as { commands: PathCommand[] }).commands;
      if (commands.length) {
        this.page.drawSvgPath(glyphToSvgPath(commands), {
          x: left + positions[index].xOffset * scale,
          y: baseline + positions[index].yOffset * scale,
          scale,
          color,
        });
      }
      left += positions[index].xAdvance * scale;
    });
    return left - x;
  }

  box(x: number, top: number, width: number, height: number, color: RGB, radius = 10) {
    this.page.drawSvgPath(roundedRect(width, height, radius), { x, y: top, color });
  }

  circle(x: number, y: number, radius: number, color: RGB) {
    this.page.drawEllipse({ x, y, xScale: radius, yScale: radius, color });
  }

  newPage(section: string, continued = "") {
    this.page = this.pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    this.section = section;
    this.continued = continued;
    this.drawHeader();
    this.y = CONTENT_TOP;
  }

  ensureSpace(height: number) {
    if (this.y - height >= CONTENT_BOTTOM) return;
    this.newPage(this.section, this.continued);
    if (!this.continued) return;
    const style = { size: 9, bold: true, color: MUTED };
    this.draw(this.fit(this.continued, style, CONTENT_WIDTH), MARGIN, this.y - 9, style);
    this.y -= 30;
  }

  gap(height: number) {
    this.y -= height;
  }

  // 여러 줄 문단 (줄 간격 1.5)
  paragraph(text: string, style: TextStyle, options: { indent?: number; width?: number } = {}) {
    const indent = options.indent ?? 0;
    const lineHeight = style.size * 1.5;
    for (const line of this.wrap(text, style, options.width ?? CONTENT_WIDTH - indent)) {
      this.ensureSpace(lineHeight);
      this.draw(line, MARGIN + indent, this.y - style.size, style);
      this.y -= lineHeight;
    }
  }

  // 시상대 로고 (public/favicon.svg와 같은 모양)
  logo(x: number, top: number, size: number) {
    const unit = size / 32;
    const bar = (left: number, barTop: number, height: number, color: RGB) =>
      this.box(x + left * unit, top - barTop * unit, 9.5 * unit, height * unit, color, 2.5 * unit);
    bar(1.5, 15, 15.5, YELLOW);
    bar(11.25, 9, 21.5, BLUE);
    bar(21, 20, 10.5, PINK);
    this.circle(x + 16 * unit, top - 4.6 * unit, 3.1 * unit, INK);
  }

  private font(style: TextStyle) {
    return style.bold ? this.fonts.bold : this.fonts.regular;
  }

  private drawHeader() {
    const top = PAGE_HEIGHT - 40;
    this.logo(MARGIN, top, 20);
    this.draw(this.appName, MARGIN + 28, top - 15, { size: 11, bold: true });
    this.drawRight(this.section, PAGE_WIDTH - MARGIN, top - 14, { size: 9, color: MUTED });
    this.page.drawLine({
      start: { x: MARGIN, y: top - 32 },
      end: { x: PAGE_WIDTH - MARGIN, y: top - 32 },
      thickness: 0.6,
      color: LINE,
    });
  }

  addFooters(partyName: string) {
    const pages = this.pdf.getPages();
    pages.forEach((page, index) => {
      this.page = page;
      const style = { size: 8, color: MUTED };
      this.draw(this.fit(partyName, style, CONTENT_WIDTH - 60), MARGIN, 32, style);
      this.drawRight(`${index + 1} / ${pages.length}`, PAGE_WIDTH - MARGIN, 32, style);
    });
  }
}

// 등수 동그라미
function rankBadge(
  writer: ReportWriter,
  x: number,
  centerY: number,
  rank: number,
  highlight: boolean,
) {
  const label = String(rank);
  writer.circle(x + 12, centerY, 12, highlight ? BLUE : PALE);
  writer.drawCentered(label, x + 12, centerY - 3.5, {
    size: label.length > 2 ? 8 : 10,
    bold: true,
    color: highlight ? WHITE : INK,
  });
}

function bar(writer: ReportWriter, x: number, centerY: number, width: number, ratio: number) {
  writer.box(x, centerY + 3, width, 6, PALE, 3);
  if (ratio > 0)
    writer.box(x, centerY + 3, Math.max(6, width * ratio), 6, ratio === 1 ? BLUE : BLUE_SOFT, 3);
}

// 우승 카드: 왼쪽 1등 이름, 오른쪽 상위 3명 시상대
function writeWinnerCard(writer: ReportWriter, view: PartyView, t: Translate) {
  const ranked = withSharedRanks(view.scores);
  const winners = ranked.filter((row) => row.rank === 1 && row.score > 0);
  const height = 150;
  writer.ensureSpace(height + 24);
  const top = writer.top;
  writer.box(MARGIN, top, CONTENT_WIDTH, height, YELLOW_TINT, 16);

  const left = MARGIN + 24;
  const textWidth = CONTENT_WIDTH * 0.5;
  writer.draw(winners.length > 1 ? t("jointWinners") : t("todaysWinner"), left, top - 36, {
    size: 10,
    bold: true,
    color: MUTED,
  });
  const names = winners.length ? winners.map((row) => writer.clean(row.name)) : [t("noWinner")];
  const nameStyle = { size: 24, bold: true };
  // 이름 단위로 줄바꿈 ('·'가 줄 앞에 오지 않게), 두 줄까지만
  const nameLines: string[] = [];
  for (const name of names) {
    const joined = `${nameLines.at(-1)} · ${name}`;
    if (nameLines.length && writer.width(joined, nameStyle) <= textWidth)
      nameLines[nameLines.length - 1] = joined;
    else nameLines.push(name);
  }
  const lines = [nameLines[0], nameLines.slice(1).join(" · ")]
    .filter(Boolean)
    .map((line) => writer.fit(line, nameStyle, textWidth));
  lines.forEach((line, index) => writer.draw(line, left, top - 70 - index * 30, nameStyle));
  const note = winners.length
    ? t("winnerScore", { count: winners[0].score })
    : t("nobodyGuessedRight");
  const noteStyle = { size: 10.5, color: MUTED };
  writer.draw(
    writer.fit(note, noteStyle, textWidth),
    left,
    top - 70 - lines.length * 30 - 4,
    noteStyle,
  );

  // 시상대: 자리는 2등·1등·3등 순서, 높이와 색은 실제 등수(공동 순위 반영)
  const PODIUM_BY_RANK: Record<number, { height: number; color: RGB }> = {
    1: { height: 66, color: BLUE },
    2: { height: 46, color: YELLOW },
    3: { height: 32, color: PINK },
  };
  // 아무도 못 맞혔으면 시상대 없음
  // 0점은 시상대에 올리지 않음
  const podium = ranked.filter((row) => row.score > 0).slice(0, 3);
  const slots = [podium[1], podium[0], podium[2]].map((row) =>
    row ? { row, ...(PODIUM_BY_RANK[row.rank] ?? PODIUM_BY_RANK[3]) } : null,
  );
  const barWidth = 52;
  const spacing = 64;
  const baseY = top - height + 20;
  const startX = MARGIN + CONTENT_WIDTH - 24 - spacing * 2 - barWidth;
  slots.forEach((slot, index) => {
    if (!slot) return;
    const x = startX + index * spacing;
    const center = x + barWidth / 2;
    writer.box(x, baseY + slot.height, barWidth, slot.height, slot.color, 6);
    writer.drawCentered(String(slot.row.rank), center, baseY + slot.height - 20, {
      size: 13,
      bold: true,
      color: slot.color === BLUE ? WHITE : INK,
    });
    const nameStyle = { size: 9.5, bold: true };
    writer.drawCentered(
      writer.fit(slot.row.name, nameStyle, spacing - 4),
      center,
      baseY + slot.height + 18,
      nameStyle,
    );
    writer.drawCentered(t("points", { count: slot.row.score }), center, baseY + slot.height + 7, {
      size: 8,
      color: MUTED,
    });
  });
  writer.gap(height + 32);
}

function writeScoreboard(writer: ReportWriter, view: PartyView, t: Translate) {
  writer.ensureSpace(60);
  writer.paragraph(t("quizScores"), { size: 15, bold: true });
  writer.paragraph(t("scoringRule"), { size: 9.5, color: MUTED });
  writer.gap(8);

  const topScore = Math.max(1, ...view.scores.map((row) => row.score));
  // 한 장에 다 들어가면 넉넉하게, 아니면 촘촘하게
  const fitsRoomy = view.scores.length * 34 <= writer.top - CONTENT_BOTTOM;
  const rowHeight = fitsRoomy ? 34 : 27;
  const barX = MARGIN + CONTENT_WIDTH * 0.48;
  const barWidth = CONTENT_WIDTH * 0.38;
  for (const { name, score, rank } of withSharedRanks(view.scores)) {
    writer.ensureSpace(rowHeight);
    const centerY = writer.top - rowHeight / 2;
    const isWinner = rank === 1 && score > 0;
    if (isWinner)
      writer.box(MARGIN - 8, writer.top - 1, CONTENT_WIDTH + 16, rowHeight - 2, BLUE_TINT, 8);
    rankBadge(writer, MARGIN, centerY, rank, isWinner);
    const nameStyle = { size: 11.5, bold: isWinner };
    writer.draw(
      writer.fit(name, nameStyle, barX - MARGIN - 50),
      MARGIN + 36,
      centerY - 4,
      nameStyle,
    );
    bar(writer, barX, centerY, barWidth, score / topScore);
    writer.drawRight(t("points", { count: score }), PAGE_WIDTH - MARGIN, centerY - 4, {
      size: 10.5,
      bold: true,
    });
    writer.gap(rowHeight);
  }
}

function writeCover(writer: ReportWriter, view: PartyView, locale: Locale, t: Translate) {
  writer.newPage(t("partyResults"), t("continued", { title: t("quizScores") }));
  writer.paragraph(view.ended ? t("partyOver") : t("resultsSoFar"), {
    size: 10,
    bold: true,
    color: BLUE,
  });
  writer.gap(4);
  writer.paragraph(view.name, { size: 30, bold: true });
  writer.gap(2);
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "long", timeStyle: "short" }).format(
    new Date(view.finishedAt ?? Date.now()),
  );
  const answerCount = view.history.reduce((sum, round) => sum + round.voteCount, 0);
  writer.paragraph(
    [
      date,
      t("peopleCount", { count: view.members.length }),
      t("questionCount", { count: view.history.length }),
      t("answersCount", { count: answerCount }),
    ].join("  ·  "),
    { size: 10, color: MUTED },
  );
  writer.gap(26);
  writeWinnerCard(writer, view, t);
  writeScoreboard(writer, view, t);
  if (!view.history.length) {
    writer.gap(16);
    writer.paragraph(t("noResultsYet"), { size: 11, color: MUTED });
  }
}

// 이유 한 개: 연한 상자 안의 인용
function writeReason(writer: ReportWriter, text: string) {
  const indent = 36;
  const style = { size: 10 };
  const width = CONTENT_WIDTH - indent - 28;
  const lines = writer.wrap(`“${writer.clean(text)}”`, style, width);
  const height = lines.length * 15 + 16;
  writer.ensureSpace(height + 6);
  const top = writer.top;
  writer.box(MARGIN + indent, top, CONTENT_WIDTH - indent, height, PALE, 8);
  writer.box(MARGIN + indent, top, 3, height, YELLOW, 1.5);
  lines.forEach((line, index) =>
    writer.draw(line, MARGIN + indent + 16, top - 20 - index * 15, style),
  );
  writer.gap(height + 6);
}

function writeRound(
  writer: ReportWriter,
  round: RoundView,
  number: number,
  total: number,
  t: Translate,
) {
  const section = t("questionNumber", { number });
  // 제목을 먼저 줄여서 '(이어서)'가 잘리지 않게
  const shortTitle = writer.fit(round.title, { size: 9, bold: true }, CONTENT_WIDTH - 140);
  writer.newPage(`${number} / ${total}`, t("continued", { title: `${section} · ${shortTitle}` }));
  writer.paragraph(section, { size: 10, bold: true, color: BLUE });
  writer.gap(4);
  writer.paragraph(round.title, { size: 21, bold: true });
  writer.gap(2);
  const details = [
    quizQuestion(round, round.type, t),
    t("answersCount", { count: round.voteCount }),
  ];
  if (round.closedEarly) details.push(t("closedEarly"));
  writer.paragraph(details.join("  ·  "), { size: 10, color: MUTED });
  writer.gap(18);

  // 정답 상자
  const answerStyle = { size: 17, bold: true, color: WHITE };
  if (round.scored) {
    // 답마다 따로 정리: 그릴 수 없는 글자만으로 된 답도 '(표시할 수 없는 글자)'로 보이게
    const answers = round.answers?.map((answer) => writer.clean(answer)) ?? null;
    const answerText = revealedAnswerText({ ...round, answers }, t);
    const lines = writer.wrap(answerText, answerStyle, CONTENT_WIDTH - 40);
    // 공동 정답이 많아 남은 자리에 안 들어가면 상자를 나눠 다음 장에 이어 그림
    let start = 0;
    while (start < lines.length) {
      // 상자 위아래 여백(44)과 아래 간격(24) + 최소 두 줄은 있어야 이 장에 그림
      writer.ensureSpace(68 + 24 * Math.min(2, lines.length - start));
      const room = Math.floor((writer.top - CONTENT_BOTTOM - 68) / 24);
      const chunk = lines.slice(start, start + room);
      start += chunk.length;
      const height = 44 + chunk.length * 24;
      const top = writer.top;
      writer.box(MARGIN, top, CONTENT_WIDTH, height, BLUE, 14);
      writer.draw(t("quizAnswerLabel"), MARGIN + 20, top - 24, {
        size: 9.5,
        bold: true,
        color: BLUE_TINT,
      });
      chunk.forEach((line, index) =>
        writer.draw(line, MARGIN + 20, top - 50 - index * 24, answerStyle),
      );
      writer.gap(height + 26);
    }
  } else {
    const style = { size: 10, color: MUTED };
    const lines = writer.wrap(t("roundNotScored"), style, CONTENT_WIDTH - 40);
    const height = 24 + lines.length * 15;
    writer.ensureSpace(height + 24);
    const top = writer.top;
    writer.box(MARGIN, top, CONTENT_WIDTH, height, PALE, 12);
    lines.forEach((line, index) => writer.draw(line, MARGIN + 20, top - 22 - index * 15, style));
    writer.gap(height + 26);
  }

  writer.ensureSpace(40);
  writer.paragraph(t("allVotes"), { size: 13, bold: true });
  writer.gap(6);
  const rankings = round.rankings ?? [];
  if (!rankings.length) writer.paragraph(t("noAnswers"), { size: 10.5, color: MUTED });

  const topVotes = Math.max(1, ...rankings.map((ranked) => ranked.votes));
  const barX = MARGIN + CONTENT_WIDTH * 0.55;
  const barWidth = CONTENT_WIDTH * 0.3;
  for (const ranked of rankings) {
    const reasons = (round.reasons ?? []).filter((reason) => reason.answer === ranked.answer);
    const answerStyle = { size: 11.5, bold: ranked.rank === 1 };
    const lines = writer.wrap(ranked.answer, answerStyle, barX - MARGIN - 52);
    const rowHeight = Math.max(34, lines.length * 16 + 18);
    // 답과 첫 이유는 같은 페이지에
    writer.ensureSpace(rowHeight + (reasons.length ? 40 : 0));
    const top = writer.top;
    rankBadge(writer, MARGIN, top - 17, ranked.rank, ranked.rank === 1);
    lines.forEach((line, index) =>
      writer.draw(line, MARGIN + 36, top - 21 - index * 16, answerStyle),
    );
    bar(writer, barX, top - 17, barWidth, ranked.votes / topVotes);
    writer.drawRight(t("votesCount", { count: ranked.votes }), PAGE_WIDTH - MARGIN, top - 21, {
      size: 10.5,
      bold: true,
    });
    writer.gap(rowHeight);
    for (const reason of reasons) writeReason(writer, reason.text);
    if (reasons.length) writer.gap(6);
  }
  writer.gap(14);
  writer.paragraph(t("tiesAndAnonymity"), { size: 8.5, color: MUTED });
}

// 결과 PDF: 표지(우승·점수), 그다음 질문마다 새 페이지 (길면 다음 장으로 이어짐)
export async function buildPartyPdf(
  view: PartyView,
  locale: Locale,
  fontBytes: { regular: Uint8Array; bold: Uint8Array; emoji: Uint8Array },
) {
  const t: Translate = (key, params) => translate(locale, key, params);
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(cffSafeFontkit);
  // 본문은 OTF(CFF)만 넣음: TTF는 subset 때 글자가 빠지는 문제가 있음
  // 이모지(TTF)는 넣지 않고 모양만 읽어 경로로 그림
  const emoji = fontkit.create(fontBytes.emoji);
  const fonts = {
    regular: await pdf.embedFont(fontBytes.regular, { subset: true }),
    bold: await pdf.embedFont(fontBytes.bold, { subset: true }),
    emoji,
    // 굵은 글씨 옆 이모지도 굵게 (가변 글꼴. getVariation은 타입 정의에 빠져 있음)
    emojiBold: (emoji as unknown as VariableFont).getVariation({ wght: 700 }),
  };
  pdf.setTitle(`${view.name} - ${t("appName")}`);
  pdf.setAuthor(t("appName"));
  pdf.setLanguage(locale);

  const writer = new ReportWriter(pdf, fonts, t("appName"), t("unprintable"));
  writeCover(writer, view, locale, t);
  view.history.forEach((round, index) =>
    writeRound(writer, round, index + 1, view.history.length, t),
  );
  writer.addFooters(view.name);
  return pdf.save();
}

async function fetchFont(path: string) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`PDF font could not be loaded: ${path}`);
  return new Uint8Array(await response.arrayBuffer());
}

export async function downloadPartyPdf(view: PartyView, locale: Locale) {
  const [regular, bold, emoji] = await Promise.all([
    fetchFont("/fonts/NanumGothic-Regular.otf"),
    fetchFont("/fonts/NanumGothic-ExtraBold.otf"),
    fetchFont("/fonts/NotoEmoji.ttf"),
  ]);
  const bytes = await buildPartyPdf(view, locale, { regular, bold, emoji });
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: "application/pdf" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${view.name.replace(/[\\/:*?"<>|]/g, "_")} - ${translate(locale, "appName")}.pdf`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
