import type { Locale } from "./i18n";
import { GameError } from "./party/errors";
import { parseQuestion } from "./party/rules";
import { LIMITS, type Question, type QuestionType, type QuizMode } from "./party/types";

const COLUMNS = [
  "title",
  "type",
  "options",
  "quizMode",
  "target",
  "targetPerson",
  "reasonRequired",
] as const;
type Column = (typeof COLUMNS)[number];

const HEADERS: Record<Locale, Record<Column, string>> = {
  ko: {
    title: "질문",
    type: "응답방식",
    options: "선택지",
    quizMode: "퀴즈방식",
    target: "맞힐등수",
    targetPerson: "대상인물",
    reasonRequired: "이유필수",
  },
  en: {
    title: "question",
    type: "answer_type",
    options: "choices",
    quizMode: "quiz",
    target: "place",
    targetPerson: "person",
    reasonRequired: "reason_required",
  },
};

// 머리글 언어와 상관없이 값은 한/영 모두 받음
const TYPES: Record<string, QuestionType> = {
  참가자: "people",
  객관식: "choice",
  people: "people",
  choice: "choice",
};
const QUIZ_MODES: Record<string, QuizMode> = {
  "": "later",
  나중선택: "later",
  등수의답: "answer",
  인물의등수: "rank",
  인물의선택: "voter",
  later: "later",
  place: "answer",
  person_rank: "rank",
  person_vote: "voter",
};
const YES = ["예", "yes"];
const NO = ["", "아니오", "no"];

const TEMPLATE_ROWS: Record<Locale, string[][]> = {
  ko: [
    [
      "좀비 사태가 나면 가장 오래 살아남을 것 같은 사람은?",
      "참가자",
      "",
      "등수의답",
      "1",
      "",
      "아니오",
    ],
    ["무인도에 딱 한 명만 데려갈 수 있다면?", "참가자", "", "인물의등수", "1", "지우", "예"],
    [
      "평생 하나만 먹어야 한다면?",
      "객관식",
      "치킨|피자|떡볶이|라면",
      "나중선택",
      "1",
      "",
      "아니오",
    ],
    [
      "우리 모임을 한 단어로 표현한다면?",
      "객관식",
      "가족|먹방|아무말 대잔치|추억",
      "등수의답",
      "2",
      "",
      "아니오",
    ],
  ],
  en: [
    ["Who would survive a zombie apocalypse the longest?", "people", "", "place", "1", "", "no"],
    ["Who would you take to a desert island?", "people", "", "person_rank", "1", "Alice", "yes"],
    [
      "If you could eat only one food forever, what would it be?",
      "choice",
      "Pizza|Burgers|Tacos|Ramen",
      "later",
      "1",
      "",
      "no",
    ],
    [
      "Describe our group in one word.",
      "choice",
      "Family|Foodies|Chaos|Memories",
      "place",
      "2",
      "",
      "no",
    ],
  ],
};

export function csvTemplate(locale: Locale) {
  return encodeCsv([COLUMNS.map((column) => HEADERS[locale][column]), ...TEMPLATE_ROWS[locale]]);
}

// 모든 칸을 따옴표로 감싸고 BOM 추가 (엑셀 UTF-8)
function encodeCsv(rows: string[][]) {
  const lines = rows.map((row) => row.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(","));
  return "\uFEFF" + lines.join("\r\n");
}

// RFC 4180 방식 읽기. 따옴표 안의 쉼표·줄바꿈 허용, 빈 줄은 건너뜀
function parseCsv(text: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let afterQuotes = false;
  const input = text.replace(/^\uFEFF/, "");

  const endRow = () => {
    row.push(field);
    if (row.some((cell) => cell.trim())) rows.push(row);
    row = [];
    field = "";
    afterQuotes = false;
  };

  for (let cursor = 0; cursor < input.length; cursor++) {
    const char = input[cursor];
    if (inQuotes) {
      if (char === '"' && input[cursor + 1] === '"') {
        field += '"';
        cursor++;
      } else if (char === '"') {
        inQuotes = false;
        afterQuotes = true;
      } else {
        field += char;
      }
    } else if (char === '"') {
      if (field || afterQuotes) throw new GameError("csvBadQuote");
      inQuotes = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
      afterQuotes = false;
    } else if (char === "\r" || char === "\n") {
      if (char === "\r" && input[cursor + 1] === "\n") cursor++;
      endRow();
    } else if (afterQuotes) {
      if (char.trim()) throw new GameError("csvTextAfterQuote");
    } else {
      field += char;
    }
  }
  if (inQuotes) throw new GameError("csvUnclosedQuote");
  endRow();
  return rows;
}

function readHeaders(cells: string[]): Record<Column, number> {
  const trimmed = cells.map((cell) => cell.trim());
  for (const headers of Object.values(HEADERS)) {
    const positions = COLUMNS.map((column) => trimmed.indexOf(headers[column]));
    if (positions.every((position) => position >= 0)) {
      if (trimmed.length !== COLUMNS.length) throw new GameError("csvExtraColumns");
      return Object.fromEntries(
        COLUMNS.map((column, index) => [column, positions[index]]),
      ) as Record<Column, number>;
    }
  }
  throw new GameError("csvHeaders");
}

export function importQuestions(text: string): Question[] {
  if (text.length > 100_000) throw new GameError("fileTooLarge");
  const [headerRow, ...rows] = parseCsv(text);
  if (!headerRow) throw new GameError("csvEmpty");
  const position = readHeaders(headerRow);
  if (rows.length < 1 || rows.length > LIMITS.queue)
    throw new GameError("csvRowCount", { max: LIMITS.queue });

  return rows.map((cells, index) => {
    const rowNumber = index + 2; // 엑셀 행 번호 (1부터, 머리글 다음)
    try {
      if (cells.length !== COLUMNS.length)
        throw new GameError("csvColumnCount", { count: COLUMNS.length });
      const cell = (column: Column) => cells[position[column]]?.trim() ?? "";

      // 영어 값은 대소문자 구분 없이. Object.hasOwn: 'toString' 같은 기본 속성은 거름
      const quizModeCell = cell("quizMode").toLowerCase();
      const quizMode = Object.hasOwn(QUIZ_MODES, quizModeCell) && QUIZ_MODES[quizModeCell];
      if (!quizMode) throw new GameError("csvQuizMode");
      const typeCell = cell("type").toLowerCase();
      const reason = cell("reasonRequired").toLowerCase();
      if (!YES.includes(reason) && !NO.includes(reason)) throw new GameError("csvReasonRequired");

      return parseQuestion({
        title: cell("title"),
        type: Object.hasOwn(TYPES, typeCell) ? TYPES[typeCell] : undefined,
        options: cell("options").split("|"),
        quizMode,
        target: cell("target") || 1,
        targetPerson: cell("targetPerson"),
        reasonRequired: YES.includes(reason),
      });
    } catch (error) {
      if (error instanceof GameError) throw new GameError("csvRow", { row: rowNumber }, 400, error);
      throw error;
    }
  });
}
