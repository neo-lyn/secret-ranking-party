import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { load } from "./helpers.mjs";

const { rankAnswers, correctGuesses, cleanText, normalizeCode, parseQuestion, withSharedRanks } =
  await load("lib/party/rules.ts");
const { addMember, applyAction, createParty } = await load("lib/party/actions.ts");
const { csvTemplate, importQuestions } = await load("lib/csv.ts");
const CSV_HEADER = "질문,응답방식,선택지,퀴즈방식,맞힐등수,대상인물,이유필수";
const { addSimulatedGuesses, addSimulatedVotes, demoAtStage, demoHost, DEMO_ME, DEMO_STAGES } =
  await load("lib/party/demo.ts");
const { drawRandomQuiz, sitOutCounts } = await load("lib/party/quiz.ts");
const { partyView } = await load("lib/party/view.ts");
const { translate } = await load("lib/i18n/index.ts");
const { content } = await load("lib/i18n/content.ts");

const round = (votes, extra = {}) => ({
  quizMode: "answer",
  target: 1,
  targetPerson: "",
  options: [],
  votes,
  ...extra,
});

describe("집계", () => {
  test("점수표는 지난 질문의 득표를 한 번 집계해 모든 참가자의 점수를 낸다", () => {
    const party = demoAtStage("reveal", "ko");
    const [past] = party.rounds;
    const [first, second, third] = party.members;
    past.quizMode = "answer";
    past.target = 1;
    past.scored = true;
    past.guesses = { [first.id]: "가", [second.id]: "다", [third.id]: "나" };
    let tallies = 0;
    past.votes = new Proxy(
      { [first.id]: "가", [second.id]: "나" },
      {
        ownKeys(votes) {
          tallies++;
          return Reflect.ownKeys(votes);
        },
      },
    );
    party.rounds.push(demoAtStage("vote", "ko").rounds[0]);
    const view = partyView(party, demoHost, { code: "DEMO00", expiresAt: 0 });
    const winners = new Set([first.id, third.id]);
    assert.deepEqual(
      new Map(view.scores.map(({ id, score }) => [id, score])),
      new Map(party.members.map(({ id }) => [id, winners.has(id) ? 1 : 0])),
    );
    assert.equal(tallies, 1);
  });
  test("같은 표 수는 공동 순위, 다음 순위는 바로 이어진다 (1, 1, 2)", () => {
    const ranked = rankAnswers(round({ a: "가", b: "나", c: "가", d: "나", e: "다" }));
    assert.deepEqual(
      ranked.map((r) => [r.answer, r.rank]),
      [
        ["가", 1],
        ["나", 1],
        ["다", 2],
      ],
    );
  });

  test("공동 순위면 해당 답이 모두 정답", () => {
    assert.deepEqual(correctGuesses(round({ a: "가", b: "나" })), ["가", "나"]);
  });

  test("표를 못 받은 사람의 등수는 0", () => {
    assert.deepEqual(correctGuesses(round({ a: "가" }, { quizMode: "rank", targetPerson: "나" })), [
      "0",
    ]);
  });

  test("점수 등수도 공동 순위 (1, 1, 2)", () => {
    const rows = withSharedRanks([{ score: 3 }, { score: 3 }, { score: 1 }]);
    assert.deepEqual(
      rows.map((row) => row.rank),
      [1, 1, 2],
    );
  });

  test("코드 입력은 영문·숫자만 대문자로", () => {
    assert.equal(normalizeCode(" ab12-cd "), "AB12CD");
    assert.equal(normalizeCode(null), "");
  });

  test("텍스트 정리: 공백을 하나로, 길이 제한", () => {
    assert.equal(cleanText("  우리   모임 ", 10), "우리 모임");
    assert.equal(cleanText("abcdef", 3), "abc");
    assert.equal(cleanText(42, 10), "");
    // 낱자(ㅋ, ㅠ)는 그대로
    assert.equal(cleanText("ㅋㅋ ㅠㅠ", 10), "ㅋㅋ ㅠㅠ");
  });
});

describe("질문 검사", () => {
  test("객관식은 선택지 2~12개", () => {
    assert.throws(() => parseQuestion({ title: "Q", type: "choice", options: ["하나"] }), {
      code: "choiceCount",
    });
  });

  test("‘몇 등인지 맞히기’는 참가자 질문에서만", () => {
    assert.throws(
      () => parseQuestion({ title: "Q", type: "choice", options: ["가", "나"], quizMode: "rank" }),
      { code: "rankQuizNeedsPeople" },
    );
  });

  test("참가자·객관식이 아닌 질문 종류는 받지 않는다", () => {
    assert.throws(() => parseQuestion({ title: "Q", type: "text" }), {
      code: "invalidQuestionType",
    });
    for (const row of ["Q,서술형,,,1,,", "Q,text,,,1,,"]) {
      assert.throws(
        () =>
          importQuestions(`${CSV_HEADER}
${row}`),
        (error) => error.code === "csvRow" && error.detail.code === "invalidQuestionType",
      );
    }
  });

  test("새 참가자 질문이 추천 목록 앞에 나오고 모든 질문의 답변 유형과 보기가 유효하다", () => {
    const firstQuestions = [
      "AI에게 뇌 외주를 가장 많이 할 것 같은 사람은?",
      "갑자기 연예인이 된다면 가장 빨리 논란에 휘말릴 사람은?",
      "말년에 가장 부자가 되어 있을 사람은?",
      "친구가 힘들 때 제일 먼저 달려와 줄 것 같은 사람은?",
      "제일 장수할 것 같은 사람은?",
      "아이돌 서바이벌에 나가면 데뷔조가 되었을 것 같은 사람은?",
      "분위기 메이커이자 없으면 허전할 사람은?",
      "상견례 프리패스상일 것 같은 사람은?",
      "연애 프로그램에 나가면 제일 화제의 인물이 될 것 같은 사람은?",
    ];
    assert.deepEqual(
      content.ko.suggestedQuestions.slice(0, firstQuestions.length),
      firstQuestions.map((title) => ({ title, type: "people", options: [] })),
    );
    for (const locale of ["ko", "en"]) {
      const { suggestedQuestions, demo } = content[locale];
      assert.equal(
        new Set(suggestedQuestions.map(({ title }) => title)).size,
        suggestedQuestions.length,
      );
      for (const question of [...suggestedQuestions, ...demo.questions]) {
        const parsed = parseQuestion({ ...question, quizMode: "later" });
        assert.equal(parsed.type, question.type);
        assert.deepEqual(parsed.options, question.options, question.title);
      }
      for (const question of suggestedQuestions.filter(({ type }) => type === "choice")) {
        assert.match(question.title, locale === "ko" ? /^다음 중 / : /^Which /);
      }
    }
  });
});

describe("질문 목록 revision", () => {
  test("저장과 시작이 같은 방식으로 revision을 비교한다", () => {
    const party = createParty("파티", "host-hash");
    addMember(party, { name: "가", tokenHash: "a" });
    addMember(party, { name: "나", tokenHash: "b" });
    const host = { role: "host", memberId: null };
    const question = { title: "Q", type: "people" };

    // 요청 본문에서 문자열로 와도 둘 다 받아들임
    applyAction(party, host, { action: "saveQueue", questions: [question], queueRevision: "0" });
    applyAction(party, host, { action: "startNext", queueRevision: "1" });
    assert.equal(party.rounds.length, 1);

    assert.throws(
      () => applyAction(party, host, { action: "saveQueue", questions: [], queueRevision: 0 }),
      {
        code: "queueChanged",
      },
    );
  });
});

describe("CSV", () => {
  test("한국어·영어 양식을 둘 다 읽는다", () => {
    for (const locale of ["ko", "en"]) {
      const questions = importQuestions(csvTemplate(locale));
      assert.equal(questions.length, 4);
      assert.equal(questions[1].quizMode, "rank");
      assert(questions[1].reasonRequired);
      assert.deepEqual(questions[2].options.length, 4);
    }
  });

  test("쉼표·따옴표·줄바꿈이 든 칸을 그대로 읽는다", () => {
    const text = `\uFEFF${CSV_HEADER}\r\n"쉼표, ""따옴표""와\n줄바꿈",참가자,,,1,,`;
    assert.equal(importQuestions(text)[0].title, '쉼표, "따옴표"와 줄바꿈');
  });

  test("영어 값은 대소문자를 가리지 않고, 기본 속성 이름은 거른다", () => {
    const [question] = importQuestions(`${CSV_HEADER}\nQ,PEOPLE,,Person_Rank,1,,`);
    assert.equal(question.type, "people");
    assert.equal(question.quizMode, "rank");
    assert.throws(
      () => importQuestions(`${CSV_HEADER}\nQ,참가자,,toString,1,,`),
      (error) => error.code === "csvRow" && error.detail.code === "csvQuizMode",
    );
  });

  test("잘못된 파일은 원인과 행 번호를 알려 준다", () => {
    assert.throws(() => importQuestions("질문,응답방식\n안녕,참가자"), { code: "csvHeaders" });
    assert.throws(() => importQuestions('"닫히지 않음'), { code: "csvUnclosedQuote" });
    const badRow = csvTemplate("ko").replace("나중선택", "아무거나");
    assert.throws(
      () => importQuestions(badRow),
      (error) => error.code === "csvRow" && error.params.row === 4,
    );
  });
});

describe("체험 모드", () => {
  test("서버와 같은 규칙으로 모든 단계에 도달한다", () => {
    for (const locale of ["ko", "en"]) {
      for (const stage of DEMO_STAGES) assert.doesNotThrow(() => demoAtStage(stage, locale));
      const revealed = demoAtStage("reveal", locale).rounds[0];
      assert.equal(revealed.phase, "reveal");
      assert.equal(Object.keys(revealed.votes).length, 6);
    }
  });

  test("영어 체험은 영어 이름을 쓴다", () => {
    assert.equal(demoAtStage("lobby", "en").members[0].name, "Alice");
  });

  test("직접 만든 질문(두 선택지·이유 필수)도 가상 투표가 규칙을 지킨다", () => {
    for (const question of [
      { title: "둘 중 하나", type: "choice", options: ["산", "바다"], reasonRequired: true },
      { title: "누구?", type: "people", options: [], reasonRequired: true },
    ]) {
      const party = demoAtStage("lobby", "ko");
      party.queue = [parseQuestion(question)];
      applyAction(party, demoHost, { action: "startNext", queueRevision: party.queueRevision });
      addSimulatedVotes(party, "ko");
      const [round] = party.rounds;
      assert.equal(Object.keys(round.votes).length, 6, question.type);
      for (const answer of Object.values(round.votes)) {
        assert(round.options.includes(answer), answer);
      }
      assert(Object.values(round.reasons).every(Boolean), "이유 필수");
      assert.doesNotThrow(() => rankAnswers(round));

      applyAction(party, demoHost, { action: "lock", roundId: round.id });
      applyAction(party, demoHost, { action: "startGuess", roundId: round.id, quizMode: "answer" });
      addSimulatedGuesses(party);
      assert.equal(Object.keys(round.guesses).length, 6);
    }
  });
});

describe("본인 퀴즈 쉬기", () => {
  // A·B가 투표한 질문. voterRounds는 A가 대상이었던 지난 본인 퀴즈 수
  function partyWithSitOuts(voterRounds) {
    const party = createParty("P", "");
    const [first, second] = ["A", "B"].map((name) => addMember(party, { name, tokenHash: name }));
    const base = { type: "choice", options: ["가", "나"], target: 1, reasonRequired: false };
    for (let index = 0; index < voterRounds; index++)
      party.rounds.push({
        ...base,
        id: `past-${index}`,
        title: "지난 질문",
        quizMode: "voter",
        targetPerson: "A",
        voterId: first.id,
        phase: "reveal",
        votes: { [first.id]: "가", [second.id]: "나" },
        guesses: {},
        reasons: {},
        scored: true,
        closedEarly: false,
      });
    party.rounds.push({
      ...base,
      id: "now",
      title: "지금 질문",
      quizMode: "later",
      targetPerson: "",
      phase: "locked",
      votes: { [first.id]: "가", [second.id]: "나" },
      guesses: {},
      reasons: {},
      scored: true,
      closedEarly: false,
    });
    return { party, first, second };
  }

  test("쉰 횟수를 세고, 랜덤은 적게 쉰 사람을 먼저 고른다", (context) => {
    const { party, first, second } = partyWithSitOuts(2);
    const counts = sitOutCounts(party);
    assert.equal(counts.get(first.id), 2);
    assert.equal(counts.get(second.id) ?? 0, 0);

    const round = party.rounds.at(-1);
    // 객관식 질문의 두 번째 모드는 본인 퀴즈. 후보가 둘이면 첫 사람(A)을 뽑게 함.
    context.mock.method(crypto, "getRandomValues", (values) => values.fill(0));
    crypto.getRandomValues.mock.mockImplementationOnce((values) => values.fill(1));
    const draft = drawRandomQuiz(party, round);
    assert.equal(draft.quizMode, "voter");
    assert.equal(draft.voterId, second.id);
  });

  test("체험 모드의 가상 맞히기는 본인 퀴즈 대상을 건너뛴다", () => {
    const party = demoAtStage("locked", "ko");
    const round = party.rounds[0];
    const voterId = Object.keys(round.votes).find((id) => id !== DEMO_ME);
    const targetPerson = party.members.find((member) => member.id === voterId).name;
    applyAction(party, demoHost, {
      action: "startGuess",
      roundId: round.id,
      quizMode: "voter",
      targetPerson,
    });
    assert.doesNotThrow(() => addSimulatedGuesses(party));
    assert(!Object.hasOwn(round.guesses, voterId));
    // 나를 뺀 가상 참가자 6명 중 대상 1명은 쉼
    assert.equal(Object.keys(round.guesses).length, 5);
    applyAction(party, demoHost, { action: "reveal", roundId: round.id });
    assert.equal(round.phase, "reveal");
  });
});

describe("강퇴", () => {
  const host = { role: "host", memberId: null };
  // A·B·C가 모두 투표하고 마감한 질문
  function lockedParty(answers = ["가", "나", "나"], target = 1) {
    const party = createParty("P", "", "");
    const members = ["A", "B", "C"].map((name) => addMember(party, { name, tokenHash: name }));
    party.queue = [
      parseQuestion({
        title: "Q",
        type: "choice",
        options: ["가", "나"],
        quizMode: "later",
        target,
      }),
    ];
    applyAction(party, host, { action: "startNext", queueRevision: party.queueRevision });
    const round = party.rounds[0];
    answers.forEach((answer, index) =>
      applyAction(
        party,
        { role: "member", memberId: members[index].id },
        { action: "vote", roundId: round.id, answer, reason: "이유" },
      ),
    );
    applyAction(party, host, { action: "lock", roundId: round.id });
    return { party, round, members };
  }

  test("본인 퀴즈 대상이 맞히기 중 강퇴돼도 정답 표는 남는다", () => {
    const { party, round, members } = lockedParty();
    const [first, second] = members;
    applyAction(party, host, {
      action: "startGuess",
      roundId: round.id,
      quizMode: "voter",
      targetPerson: "A",
    });
    applyAction(
      party,
      { role: "member", memberId: second.id },
      {
        action: "guess",
        roundId: round.id,
        answer: "가",
      },
    );
    applyAction(party, host, { action: "kick", memberId: first.id });

    assert.equal(round.votes[first.id], "가");
    assert.deepEqual(correctGuesses(round), ["가"]);
    assert(!Object.hasOwn(round.reasons, first.id), "이유는 지움");
    // 대상이 이미 목록에서 빠졌으니 기대 제출 수에서 다시 빼지 않음 (B·C)
    const tv = partyView(party, { role: "screen", memberId: null }, { code: "X", expiresAt: 0 });
    assert.equal(tv.round.expectedCount, 2);
    applyAction(party, host, { action: "reveal", roundId: round.id });
    assert.equal(tv.members.length, 2);
  });

  test("고르기만 한 본인 퀴즈의 대상이 강퇴되면 초안이 사라진다", () => {
    const { party, round, members } = lockedParty();
    applyAction(party, host, {
      action: "draftQuiz",
      roundId: round.id,
      quizMode: "voter",
      targetPerson: "B",
    });
    applyAction(party, host, { action: "kick", memberId: members[1].id });
    assert.equal(round.quizDraft, undefined);
    assert(!Object.hasOwn(round.votes, members[1].id));
    assert.equal(party.kicked[0].name, "B");
  });

  test("유일한 투표자가 나가면 랜덤 등수 퀴즈는 1등의 답 없음으로 진행한다", () => {
    const { party, round, members } = lockedParty(["가"], 3);
    applyAction(party, host, { action: "kick", memberId: members[0].id });
    applyAction(party, host, { action: "draftQuiz", roundId: round.id, random: true });
    assert.equal(round.quizDraft.quizMode, "answer");
    assert.equal(round.quizDraft.target, 1);
    applyAction(party, host, {
      action: "startGuess",
      roundId: round.id,
      draftId: round.quizDraft.id,
    });
    assert.deepEqual(correctGuesses(round), ["__none__"]);
  });
});

describe("진행자 변경 규칙", () => {
  test("참가자가 두 명 모여야 진행자 변경을 제안할 수 있다", () => {
    const party = createParty("P", "host", "");
    const player = addMember(party, { name: "가람", tokenHash: "player" });
    const actor = { role: "member", memberId: player.id };
    const proposal = { action: "proposeHost", candidateId: player.id };
    assert.throws(() => applyAction(party, actor, proposal), { code: "electionNeedsTwoPlayers" });
    assert.equal(party.hostTokenHash, "host");
    assert.equal(party.hostElection, undefined);
    addMember(party, { name: "나래", tokenHash: "second" });
    applyAction(party, actor, proposal);
    assert.equal(party.hostElection.approvals.length, 1);
  });
});

describe("닉네임 변경", () => {
  const host = { role: "host", memberId: null };
  const as = (member) => ({ role: "member", memberId: member.id });
  const rename = (party, member, name) =>
    applyAction(party, as(member), { action: "rename", name });

  // 참가자 질문을 시작하고 각자 votes 순서대로 투표한 뒤 마감
  function lockedPeopleRound(names, votes, queue = []) {
    const party = createParty("P", "", "");
    const members = names.map((name) => addMember(party, { name, tokenHash: name }));
    party.queue = [
      parseQuestion({ title: "누구?", type: "people", quizMode: "later" }),
      ...queue.map(parseQuestion),
    ];
    applyAction(party, host, { action: "startNext", queueRevision: party.queueRevision });
    const round = party.rounds[0];
    members.forEach((member, index) =>
      applyAction(party, as(member), {
        action: "vote",
        roundId: round.id,
        answer: votes[index],
        reason: `이유 ${index}`,
      }),
    );
    applyAction(party, host, { action: "lock", roundId: round.id });
    return { party, round, members };
  }

  test("질문 사이에만 바꿀 수 있다", () => {
    const party = createParty("P", "", "");
    const [first, second] = ["A", "B"].map((name) => addMember(party, { name, tokenHash: name }));
    rename(party, first, "에이");
    assert.equal(first.name, "에이");

    party.queue = [parseQuestion({ title: "누구?", type: "people", quizMode: "later" })];
    applyAction(party, host, { action: "startNext", queueRevision: party.queueRevision });
    const round = party.rounds[0];
    assert.throws(() => rename(party, first, "A"), { code: "renameDuringRound" });
    for (const member of [first, second])
      applyAction(party, as(member), { action: "vote", roundId: round.id, answer: "B" });
    applyAction(party, host, { action: "lock", roundId: round.id });
    assert.throws(() => rename(party, first, "A"), { code: "renameDuringRound" });
    applyAction(party, host, { action: "startGuess", roundId: round.id, quizMode: "answer" });
    assert.throws(() => rename(party, first, "A"), { code: "renameDuringRound" });
    applyAction(party, host, { action: "reveal", roundId: round.id });

    rename(party, first, "A");
    assert.equal(first.name, "A");
    assert.throws(() => applyAction(party, host, { action: "rename", name: "진행자" }), {
      code: "joinFirst",
    });
  });

  test("지난 결과와 퀴즈 대상도 새 이름으로 바뀐다", () => {
    const { party, round, members } = lockedPeopleRound(
      ["A", "B", "C"],
      ["A", "A", "B"],
      [{ title: "A가 고른 사람은?", type: "people", quizMode: "voter", targetPerson: "A" }],
    );
    const [first, second, third] = members;
    applyAction(party, host, {
      action: "draftQuiz",
      roundId: round.id,
      quizMode: "voter",
      targetPerson: "A",
    });
    applyAction(party, host, {
      action: "startGuess",
      roundId: round.id,
      draftId: round.quizDraft.id,
    });
    applyAction(party, as(second), { action: "guess", roundId: round.id, answer: "A" });
    applyAction(party, as(third), { action: "guess", roundId: round.id, answer: "B" });
    applyAction(party, host, { action: "reveal", roundId: round.id });
    party.recentRandomPeople = ["A", "B"];

    rename(party, first, "에이");

    const view = partyView(party, as(second), { code: "X", expiresAt: 0, includeHistory: true });
    assert.deepEqual(view.round.options, ["에이", "B", "C"]);
    assert.deepEqual(
      view.round.rankings.map((ranked) => ranked.answer),
      ["에이", "B"],
    );
    assert.deepEqual(view.round.answers, ["에이"]);
    assert.deepEqual(view.round.reasons.map((reason) => reason.answer).sort(), [
      "B",
      "에이",
      "에이",
    ]);
    assert.equal(view.round.targetPerson, "에이");
    assert.equal(round.quizDraft.targetPerson, "에이");
    assert.deepEqual(round.guesses, { [second.id]: "에이", [third.id]: "B" });
    assert.equal(view.scores.find((row) => row.id === second.id).score, 1);
    assert.equal(party.queue[0].targetPerson, "에이");
    assert.deepEqual(party.recentRandomPeople, ["에이", "B"]);
  });

  test("등수 예상값은 이름이 숫자여도 바꾸지 않는다", () => {
    const { party, round, members } = lockedPeopleRound(["2", "B", "C"], ["B", "2", "B"]);
    const [numbered, second, third] = members;
    applyAction(party, host, {
      action: "startGuess",
      roundId: round.id,
      quizMode: "rank",
      targetPerson: "2",
    });
    applyAction(party, as(numbered), { action: "guess", roundId: round.id, answer: "2" });
    applyAction(party, as(second), { action: "guess", roundId: round.id, answer: "1" });
    applyAction(party, as(third), { action: "guess", roundId: round.id, answer: "2" });
    applyAction(party, host, { action: "reveal", roundId: round.id });

    rename(party, numbered, "둘");

    assert.equal(round.targetPerson, "둘");
    assert.equal(round.votes[second.id], "둘");
    assert.deepEqual(round.guesses, {
      [numbered.id]: "2",
      [second.id]: "1",
      [third.id]: "2",
    });
    assert.deepEqual(correctGuesses(round), ["2"]);
  });

  test("객관식 선택지와 이름이 같으면 퀴즈 대상의 이름만 바꾼다", () => {
    const party = createParty("P", "host", "");
    const [first, second] = ["가", "나"].map((name) => addMember(party, { name, tokenHash: name }));
    party.queue = [
      parseQuestion({
        title: "Q",
        type: "choice",
        options: ["가", "나"],
        quizMode: "voter",
        targetPerson: "가",
      }),
    ];
    applyAction(party, host, { action: "startNext", queueRevision: party.queueRevision });
    const round = party.rounds[0];
    applyAction(party, as(first), { action: "vote", roundId: round.id, answer: "가" });
    applyAction(party, host, { action: "lock", roundId: round.id });
    applyAction(party, host, { action: "draftQuiz", roundId: round.id });
    applyAction(party, host, {
      action: "startGuess",
      roundId: round.id,
      draftId: round.quizDraft.id,
    });
    applyAction(party, as(second), { action: "guess", roundId: round.id, answer: "가" });
    applyAction(party, host, { action: "reveal", roundId: round.id });
    rename(party, first, "가람");
    assert.equal(round.targetPerson, "가람");
    assert.equal(round.quizDraft.targetPerson, "가람");
    assert.deepEqual(round.options, ["가", "나"]);
    assert.equal(round.votes[first.id], "가");
    assert.equal(round.guesses[second.id], "가");
  });

  test("이미 있거나 강퇴된 이름으로는 못 바꾼다", () => {
    const party = createParty("P", "", "");
    const [first, , third] = ["A", "가", "C"].map((name) =>
      addMember(party, { name, tokenHash: name }),
    );
    applyAction(party, host, { action: "kick", memberId: third.id });
    for (const name of ["가", "가".normalize("NFD"), " C "])
      assert.throws(() => rename(party, first, name), { code: "nicknameTaken" }, name);
    assert.throws(() => rename(party, first, "  "), { code: "nicknameRequired" });
    assert.throws(() => rename(party, first, "__none__"), { code: "nicknameReserved" });
    rename(party, first, "A");
    assert.equal(first.name, "A");
  });

  test("체험 모드에서도 바꿀 수 있다", () => {
    const party = demoAtStage("reveal", "ko");
    const me = party.members.find((member) => member.id === DEMO_ME);
    const oldName = me.name;
    applyAction(party, demoHost, { action: "rename", name: "새 이름" });
    assert.equal(me.name, "새 이름");
    assert(party.rounds[0].options.includes("새 이름"));
    assert(!party.rounds[0].options.includes(oldName));
  });
});

describe("번역", () => {
  test("입력 안내에서 실명과 연락처를 개인정보의 예로 든다", () => {
    for (const key of [
      "partyPrivacy",
      "nicknamePrivacy",
      "questionPrivacy",
      "reasonShownAnonymously",
      "privacyRulesBody",
    ]) {
      assert.match(translate("ko", key), /실명·연락처 등 개인정보/, key);
      assert.match(translate("en", key), /personal information/i, key);
    }
  });
  test("영어 서수와 한국어 조사를 맞춘다", () => {
    assert.equal(translate("en", "quizPlacePeople", { place: 2 }), "Who came 2nd?");
    assert.equal(translate("en", "placeLabel", { place: 11 }), "11th");
    assert.equal(
      translate("ko", "quizVoterPeople", { person: "민준" }),
      "민준이 투표에서 고른 사람은 누구입니까?",
    );
    assert.equal(
      translate("ko", "quizVoterPeople", { person: "지우" }),
      "지우가 투표에서 고른 사람은 누구입니까?",
    );
    assert.equal(translate("ko", "guessedWrong", { guess: "1등" }), "내 예상은 1등이었습니다.");
    assert.equal(translate("ko", "guessedWrong", { guess: "지우" }), "내 예상은 지우였습니다.");
  });

  test("모르는 오류 키가 와도 멈추지 않는다", () => {
    assert.equal(translate("ko", "someFutureError"), translate("ko", "serverError"));
  });

  test("질문 길이는 정리한 글자로 잰다 (NFD 한글)", () => {
    const title = "가".repeat(160).normalize("NFD");
    assert.equal(parseQuestion({ title, type: "people" }).title.length, 160);
  });
});

describe("저장된 파티", () => {
  // 브라우저 저장소 대신 Map
  const store = new Map();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key) => store.get(key) ?? null,
      setItem: (key, value) => store.set(key, String(value)),
      removeItem: (key) => store.delete(key),
      clear: () => store.clear(),
    },
  });

  test("최근에 갱신한 파티가 마지막에 온다", async () => {
    const { loadSavedParties, updateSavedParty } = await load("lib/saved-parties.ts");
    updateSavedParty("A", { partyName: "가" });
    updateSavedParty("B", { partyName: "나" });
    updateSavedParty("A", { partyName: "가" });
    assert.deepEqual(Object.keys(loadSavedParties()), ["B", "A"]);
    assert.deepEqual(Object.keys(JSON.parse(store.get("ranking-party:parties"))), ["B", "A"]);
  });

  test("다른 탭에서 바꾼 개인 코드와 삭제한 방은 이 탭이 저장해도 되돌아가지 않는다", async () => {
    const { loadSavedParties, updateSavedParty } = await load("lib/saved-parties.ts");
    updateSavedParty("FIRST", { partyName: "첫 방", playerPersonalCode: "이전 코드" });
    updateSavedParty("EXPIRED", { partyName: "만료된 방" });

    // 두 번째 탭이 공유 저장소에 새 코드를 쓰고 만료된 방을 지운다.
    const key = "ranking-party:parties";
    const latest = JSON.parse(store.get(key));
    latest.FIRST.playerPersonalCode = "새 코드";
    delete latest.EXPIRED;
    store.set(key, JSON.stringify(latest));

    updateSavedParty("OTHER", { partyName: "다른 방" });
    assert.equal(loadSavedParties().FIRST.playerPersonalCode, "새 코드");
    assert.ok(!Object.hasOwn(JSON.parse(store.get(key)), "EXPIRED"));
  });

  test("쓰기 실패 중의 변경만 보관하고 저장소가 복구되면 다른 탭 변경과 합친다", async (context) => {
    const { forgetSavedParty, loadSavedParties, updateSavedParty } =
      await load("lib/saved-parties.ts");
    updateSavedParty("KEPT", { partyName: "기존 방", playerPersonalCode: "이전 코드" });
    updateSavedParty("GONE", { partyName: "끝난 방" });
    const blocked = context.mock.method(localStorage, "setItem", () => {
      throw new Error("저장 공간 부족");
    });
    updateSavedParty("KEPT", { partyName: "바뀐 방 이름" });
    forgetSavedParty("GONE");
    assert.equal(loadSavedParties().KEPT.partyName, "바뀐 방 이름");
    assert.ok(!Object.hasOwn(loadSavedParties(), "GONE"));

    const key = "ranking-party:parties";
    const latest = JSON.parse(store.get(key));
    latest.KEPT.playerPersonalCode = "재발급 코드";
    store.set(key, JSON.stringify(latest));
    blocked.mock.restore();
    updateSavedParty("NEXT", { partyName: "다음 방" });
    const saved = JSON.parse(store.get(key));
    assert.deepEqual(saved.KEPT, { partyName: "바뀐 방 이름", playerPersonalCode: "재발급 코드" });
    assert.ok(!Object.hasOwn(saved, "GONE"));
  });

  test("진행자가 바뀐 뒤 그 전의 host=1 링크로 열면 참가자 토큰으로 이어진다", async () => {
    const { loadSavedParties, moveSavedRole, savedIdentity, updateSavedParty } =
      await load("lib/saved-parties.ts");
    updateSavedParty("C", { partyName: "다", hostToken: "host-token", hostPersonalCode: "H1" });
    moveSavedRole("C", "member", "host-token");
    assert.deepEqual(savedIdentity(loadSavedParties().C, true), {
      asHost: false,
      token: "host-token",
      personalCode: "H1",
    });
    // 진행자 칸이 있으면 주소대로
    updateSavedParty("D", { partyName: "라", hostToken: "h", playerToken: "p" });
    assert.equal(savedIdentity(loadSavedParties().D, true).token, "h");
    assert.equal(savedIdentity(loadSavedParties().D, false).token, "p");
    // 저장된 것이 없으면 주소대로 (빈 토큰)
    assert.deepEqual(savedIdentity(undefined, true), { asHost: true, token: "", personalCode: "" });
  });

  test("새 진행자가 host=1 없는 초대 링크로 열면 진행자 토큰으로 이어진다", async () => {
    const { loadSavedParties, moveSavedRole, savedIdentity, updateSavedParty } =
      await load("lib/saved-parties.ts");
    updateSavedParty("E", {
      partyName: "마",
      playerToken: "player-token",
      playerPersonalCode: "P1",
    });
    moveSavedRole("E", "host", "player-token");
    assert.deepEqual(savedIdentity(loadSavedParties().E, false), {
      asHost: true,
      token: "player-token",
      personalCode: "P1",
    });
    assert.deepEqual(savedIdentity(undefined, false), {
      asHost: false,
      token: "",
      personalCode: "",
    });
  });

  test("두 탭이 같은 승격을 처리해도 복귀 정보와 새 신원을 지우지 않는다", async () => {
    const { loadSavedParties, moveSavedRole, updateSavedParty } =
      await load("lib/saved-parties.ts");
    updateSavedParty("F", { partyName: "바", playerToken: "first", playerPersonalCode: "P2" });
    moveSavedRole("F", "host", "first");
    moveSavedRole("F", "host", "first");
    assert.deepEqual(loadSavedParties().F, {
      partyName: "바",
      hostToken: "first",
      hostPersonalCode: "P2",
    });
    updateSavedParty("F", { partyName: "바", hostToken: "next", hostPersonalCode: "P3" });
    moveSavedRole("F", "member", "first");
    assert.equal(loadSavedParties().F.hostToken, "next");
  });
});
