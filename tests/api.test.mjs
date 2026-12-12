import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { load, startApi } from "./helpers.mjs";

const DAY = 86_400_000;
const people = (title, extra = {}) => ({
  title,
  type: "people",
  options: [],
  quizMode: "later",
  target: 1,
  ...extra,
});

let api;
before(async () => {
  api = await startApi();
});
after(() => api.close());

describe("입장", () => {
  test("닉네임 중복과 진행자 권한을 확인한다", async () => {
    const party = await api.partyWith(["가람"]);
    assert.equal(
      (await api.post("join", { code: party.code, name: "가람" })).error,
      "nicknameTaken",
    );
    const intruder = await api.post(
      "joinHost",
      { code: party.code, name: "악의" },
      party.players[0].token,
    );
    assert.equal(intruder.status, 403);
  });

  test("참여하지 않은 진행자가 코드로 들어오면 새 신원 없이 진행자로 참여한다", async () => {
    const party = await api.partyWith([], { hostPlays: false, password: "abcd" });
    const joined = await api.post("join", { code: party.code, name: "진행자" }, party.host);
    assert.equal(joined.status, 200);
    assert.equal(joined.token, undefined);
    assert.equal(joined.view.role, "host");
    assert.deepEqual(
      joined.view.members.map((member) => [member.id, member.name]),
      [[joined.view.memberId, "진행자"]],
    );
  });

  test("입장 저장을 재시도하는 사이 진행자가 바뀌면 새 참가자의 복귀 정보를 준다", async () => {
    const party = await api.partyWith(["가람"], { hostPlays: false });
    const { code, host, players } = party;
    // 처음 읽은 상태를 돌려주기 직전에 다른 탭이 진행 권한을 넘긴다.
    globalThis.testEnv.DB = {
      prepare(sql) {
        return {
          bind(...args) {
            return {
              async first() {
                const row = await api.DB.prepare(sql)
                  .bind(...args)
                  .first();
                globalThis.testEnv.DB = api.DB;
                await api.post("handOverHost", { code, memberId: players[0].view.memberId }, host);
                return row;
              },
            };
          },
        };
      },
    };
    try {
      const joined = await api.post("join", { code, name: "나래" }, host);
      assert.equal(joined.view.role, "member");
      assert.ok(joined.token && joined.recoveryCode);
      assert.equal((await api.get(code, { token: joined.token })).memberId, joined.view.memberId);
    } finally {
      globalThis.testEnv.DB = api.DB;
    }
  });

  test("질문이 진행 중이면 정답 공개 뒤에만 들어올 수 있다", async () => {
    const party = await api.partyWith(["가람"]);
    await api.queue(party, [people("Q1"), people("Q2")]);
    await api.startNext(party);
    assert.equal(
      (await api.post("join", { code: party.code, name: "늦은사람" })).error,
      "joinDuringRound",
    );
  });
});

describe("질문 목록", () => {
  test("다른 화면이 먼저 저장했으면 409로 막는다", async () => {
    const party = await api.partyWith(["가람"]);
    const first = await api.post(
      "saveQueue",
      { code: party.code, questions: [people("Q")], queueRevision: 0 },
      party.host,
    );
    assert.equal(first.view.queueCount, 1);
    const stale = await api.post(
      "saveQueue",
      { code: party.code, questions: [], queueRevision: 0 },
      party.host,
    );
    assert.equal(stale.status, 409);
  });

  test("퀴즈 대상이 개명하면 이전 질문 편집본을 거절한다", async () => {
    const party = await api.partyWith(["가람", "나래"]);
    const [target, other] = party.players;
    const { view: draft } = await api.queue(party, [
      people("첫 질문", { quizMode: "voter", targetPerson: "가람" }),
      people("둘째 질문", { quizMode: "rank", targetPerson: "가람" }),
    ]);
    const rename = (player, name) => api.post("rename", { code: party.code, name }, player.token);
    assert.equal((await rename(other, "다솜")).view.queueRevision, draft.queueRevision);
    assert.equal((await rename(target, "새이름")).status, 200);

    const stale = await api.post(
      "saveQueue",
      { code: party.code, queueRevision: draft.queueRevision, questions: draft.queue },
      party.host,
    );
    assert.equal(stale.status, 409);
    assert.equal(stale.error, "queueChanged");
    const current = await api.get(party.code, { token: party.host });
    assert.deepEqual(
      current.queue.map((question) => question.targetPerson),
      ["새이름", "새이름"],
    );
    assert.equal(current.queueRevision, draft.queueRevision + 1);
  });

  test("참가자와 TV는 질문 목록을 받지 않는다", async () => {
    const party = await api.partyWith(["가람"]);
    await api.queue(party, [people("비밀 질문")]);
    assert.equal((await api.get(party.code, { token: party.players[0].token })).queue, null);
    assert.equal((await api.get(party.code, { tvKey: party.tvKey })).queue, null);
    const denied = await api.post(
      "saveQueue",
      { code: party.code, questions: [], queueRevision: 1 },
      party.players[0].token,
    );
    assert.equal(denied.status, 403);
  });
});

describe("비밀 투표", () => {
  test("공개 전에는 누구에게도 득표·순위·이유가 가지 않는다", async () => {
    const party = await api.partyWith(["가람", "나래"]);
    await api.queue(party, [people("Q", { reasonRequired: true })]);
    const roundId = await api.startNext(party);

    const noReason = await api.post(
      "vote",
      { code: party.code, roundId, answer: "가람" },
      party.host,
    );
    assert.equal(noReason.error, "reasonRequired");

    const voters = [party.host, ...party.players.map((p) => p.token)];
    await Promise.all(
      voters.map((token, i) =>
        api.post(
          "vote",
          { code: party.code, roundId, answer: "가람", reason: `비밀이유${i}` },
          token,
        ),
      ),
    );

    for (const viewer of [
      { token: party.host },
      { token: party.players[0].token },
      { tvKey: party.tvKey },
    ]) {
      const view = await api.get(party.code, viewer);
      assert.equal(view.round.voteCount, 3, "동시 투표가 하나도 사라지지 않음");
      assert.equal(view.round.rankings, null);
      assert.equal(view.round.reasons, null);
      assert(!JSON.stringify(view).includes("비밀이유2"), "남의 이유는 안 보임");
    }
    assert(!("round" in (await api.get(party.code))), "손님은 질문을 받지 않음");
  });

  test("진행자와 TV는 누가 냈는지만 본다", async () => {
    const party = await api.partyWith(["가람"]);
    await api.queue(party, [people("Q")]);
    const roundId = await api.startNext(party);
    await api.post("vote", { code: party.code, roundId, answer: "가람" }, party.players[0].token);

    const host = await api.get(party.code, { token: party.host });
    assert.deepEqual(
      host.members.map((m) => m.voted),
      [false, true],
    );
    const tv = await api.get(party.code, { tvKey: party.tvKey });
    assert.deepEqual(
      tv.members.map((m) => m.voted),
      [false, true],
    );
    assert.equal(tv.round.myVote, null);
    const player = await api.get(party.code, { token: party.players[0].token });
    assert(player.members.every((m) => m.voted === null));
    assert.equal(player.round.myVote, "가람");
  });
});

describe("퀴즈와 점수", () => {
  test("N등 맞히기: 맞히면 1점, 공동 순위는 1, 1, 2", async () => {
    const party = await api.partyWith(["가람", "나래", "다온"]);
    await api.queue(party, [people("Q1"), people("Q2")]);
    const roundId = await api.startNext(party);
    const votes = ["가람", "가람", "나래", "나래"];
    const voters = [party.host, ...party.players.map((p) => p.token)];
    await Promise.all(
      voters.map((token, i) =>
        api.post("vote", { code: party.code, roundId, answer: votes[i] }, token),
      ),
    );

    assert.equal(
      (await api.post("lock", { code: party.code, roundId }, party.players[0].token)).status,
      403,
    );
    await api.post("lock", { code: party.code, roundId }, party.host);
    const guessing = await api.post(
      "startGuess",
      { code: party.code, roundId, quizMode: "answer", target: 1 },
      party.host,
    );
    assert.equal(guessing.view.round.rankings, null);

    await api.post("guess", { code: party.code, roundId, answer: "나래" }, party.host);
    await api.post("guess", { code: party.code, roundId, answer: "다온" }, party.players[0].token);
    const revealed = await api.post("reveal", { code: party.code, roundId }, party.host);

    assert.deepEqual(revealed.view.round.answers, ["가람", "나래"]);
    assert.deepEqual(
      revealed.view.round.rankings.map((r) => r.rank),
      [1, 1],
    );
    assert.equal(revealed.view.scores.find((s) => s.id === party.hostId).score, 1);
    assert.equal(revealed.view.scores.find((s) => s.name === "가람").score, 0);
  });

  test("그 등수가 없으면 ‘해당 순위 없음’이 정답이다", async () => {
    const party = await api.partyWith(["가람"]);
    await api.queue(party, [
      { title: "메뉴?", type: "choice", options: ["치킨", "피자"], quizMode: "later", target: 1 },
    ]);
    const roundId = await api.startNext(party);
    await api.post("vote", { code: party.code, roundId, answer: "치킨" }, party.host);
    await api.post("lock", { code: party.code, roundId }, party.host);
    const guessing = await api.post(
      "startGuess",
      { code: party.code, roundId, quizMode: "answer", target: 9 },
      party.host,
    );
    assert(guessing.view.round.guessOptions.includes("__none__"));
    await api.post("guess", { code: party.code, roundId, answer: "__none__" }, party.host);
    const revealed = await api.post("reveal", { code: party.code, roundId }, party.host);
    assert.deepEqual(revealed.view.round.answers, ["__none__"]);
  });

  test("몇 등인지 맞히기: 표를 못 받았으면 0", async () => {
    const party = await api.partyWith(["가람", "마루"]);
    await api.queue(party, [people("Q", { quizMode: "rank", targetPerson: "마루" })]);
    const roundId = await api.startNext(party);
    await api.post("vote", { code: party.code, roundId, answer: "가람" }, party.host);
    await api.post("lock", { code: party.code, roundId }, party.host);
    const wrongPerson = await api.post(
      "startGuess",
      { code: party.code, roundId, quizMode: "rank", targetPerson: "없는사람" },
      party.host,
    );
    assert.equal(wrongPerson.error, "rankTargetRequired");
    await api.post(
      "startGuess",
      { code: party.code, roundId, quizMode: "rank", targetPerson: "마루" },
      party.host,
    );
    await api.post("guess", { code: party.code, roundId, answer: "0" }, party.host);
    const revealed = await api.post("reveal", { code: party.code, roundId }, party.host);
    assert.deepEqual(revealed.view.round.answers, ["0"]);
  });

  test("랜덤 퀴즈는 세 종류가 다 나오고, 같은 사람이 연달아 뽑히지 않는다", async () => {
    const party = await api.partyWith(["가람", "나래", "다온"]);
    await api.queue(party, [people("Q")]);
    const roundId = await api.startNext(party);
    const voters = [party.host, ...party.players.map((p) => p.token)];
    await Promise.all(
      voters.map((token) => api.post("vote", { code: party.code, roundId, answer: "가람" }, token)),
    );
    await api.post("lock", { code: party.code, roundId }, party.host);

    const modes = new Set();
    let lastPerson = "";
    for (let i = 0; i < 60; i++) {
      const { view } = await api.post(
        "draftQuiz",
        { code: party.code, roundId, random: true },
        party.host,
      );
      const draft = view.round.quizDraft;
      modes.add(draft.quizMode);
      if (draft.targetPerson) {
        assert.notEqual(draft.targetPerson, lastPerson);
        lastPerson = draft.targetPerson;
      }
      assert.equal(view.round.answers, null, "뽑기만 해서는 정답이 나가지 않음");
      assert.equal(
        (await api.get(party.code, { tvKey: party.tvKey })).round.quizDraft.id,
        draft.id,
        "TV에도 같은 퀴즈",
      );
    }
    assert.deepEqual([...modes].sort(), ["answer", "rank", "voter"]);
  });

  test("누가 뭘 골랐는지 맞히기 + 오래된 퀴즈로는 시작할 수 없다", async () => {
    const party = await api.partyWith(["가람", "나래"]);
    await api.queue(party, [people("Q")]);
    const roundId = await api.startNext(party);
    await api.post("vote", { code: party.code, roundId, answer: "나래" }, party.players[0].token);
    await api.post("lock", { code: party.code, roundId }, party.host);

    const draft = await api.post(
      "draftQuiz",
      { code: party.code, roundId, quizMode: "voter", targetPerson: "가람" },
      party.host,
    );
    const stale = await api.post(
      "startGuess",
      { code: party.code, roundId, draftId: "old" },
      party.host,
    );
    assert.equal(stale.status, 409);
    const started = await api.post(
      "startGuess",
      { code: party.code, roundId, draftId: draft.view.round.quizDraft.id },
      party.host,
    );
    assert(!started.view.round.guessOptions.includes("__none__"));
    await api.post("guess", { code: party.code, roundId, answer: "나래" }, party.host);
    const revealed = await api.post("reveal", { code: party.code, roundId }, party.host);
    assert.deepEqual(revealed.view.round.answers, ["나래"]);
    assert.equal(revealed.view.scores.find((s) => s.id === party.hostId).score, 1);
  });
});

describe("본인 퀴즈 쉬기", () => {
  // 참가자 3명(진행자·가람·나래)이 모두 투표하고 마감한 질문
  async function lockedRound() {
    const party = await api.partyWith(["가람", "나래"]);
    await api.queue(party, [people("Q")]);
    const roundId = await api.startNext(party);
    const voters = [party.host, ...party.players.map((p) => p.token)];
    for (const token of voters)
      await api.post("vote", { code: party.code, roundId, answer: "나래" }, token);
    await api.post("lock", { code: party.code, roundId }, party.host);
    return { party, roundId };
  }

  test("본인 퀴즈의 대상은 예상을 낼 수 없다", async () => {
    const { party, roundId } = await lockedRound();
    const [garam, narae] = party.players;
    await api.post(
      "startGuess",
      { code: party.code, roundId, quizMode: "voter", targetPerson: "가람" },
      party.host,
    );
    const refused = await api.post(
      "guess",
      { code: party.code, roundId, answer: "나래" },
      garam.token,
    );
    assert.equal(refused.error, "voterSitsOut");
    assert.equal((await api.get(party.code, { token: garam.token })).round.sittingOut, true);
    assert.equal((await api.get(party.code, { token: narae.token })).round.sittingOut, false);
    const accepted = await api.post(
      "guess",
      { code: party.code, roundId, answer: "나래" },
      narae.token,
    );
    assert.equal(accepted.status, 200);
  });

  test("본인 퀴즈의 기대 제출 수는 대상 본인을 뺀다", async () => {
    const voter = await lockedRound();
    assert.equal(
      (await api.get(voter.party.code, { token: voter.party.host })).round.expectedCount,
      3,
    );
    const guessing = await api.post(
      "startGuess",
      { code: voter.party.code, roundId: voter.roundId, quizMode: "voter", targetPerson: "가람" },
      voter.party.host,
    );
    assert.equal(guessing.view.round.expectedCount, 2);
    assert.equal(
      (await api.get(voter.party.code, { tvKey: voter.party.tvKey })).round.expectedCount,
      2,
    );
    const revealed = await api.post(
      "reveal",
      { code: voter.party.code, roundId: voter.roundId },
      voter.party.host,
    );
    assert.equal(revealed.view.members.find((member) => member.name === "가람").sitOuts, 1);
    assert.equal(revealed.view.members.find((member) => member.name === "나래").sitOuts, 0);

    const answer = await lockedRound();
    const answerGuessing = await api.post(
      "startGuess",
      { code: answer.party.code, roundId: answer.roundId, quizMode: "answer", target: 1 },
      answer.party.host,
    );
    assert.equal(answerGuessing.view.round.expectedCount, 3);
  });
});

describe("파티 끝", () => {
  test("본인 퀴즈 정답과 점수는 남기고 DB에는 개인별 응답을 남기지 않는다", async () => {
    const party = await api.partyWith(["구름"]);
    const {
      code,
      host,
      players: [guest],
    } = party;
    await api.queue(party, [people("Q"), people("미사용 질문")]);
    const roundId = await api.startNext(party);
    const step = (action, body = {}, token = host) =>
      api.post(action, { code, roundId, ...body }, token);
    await step("vote", { answer: "진행자", reason: "잘 웃어요" }, guest.token);
    await step("lock");
    await step("startGuess", { quizMode: "voter", targetPerson: "구름" });
    await step("guess", { answer: "진행자" });
    const before = (await step("reveal")).view;
    assert.equal(before.scores[0].score, 1);
    const ended = (await step("end")).view;
    const raw = JSON.parse(
      await api.DB.prepare("SELECT state FROM parties WHERE code = ?").bind(code).first("state"),
    );
    for (const field of ["votes", "guesses", "reasons"]) assert.deepEqual(raw.rounds[0][field], {});
    assert.equal(raw.rounds[0].voterId, undefined);
    assert.equal(raw.queue.length, 0);
    const resumed = (await api.post("resume", { code, personalCode: guest.recoveryCode })).view;
    for (const view of [ended, resumed, await api.get(code, { tvKey: party.tvKey })]) {
      assert.deepEqual(view.scores, before.scores);
      for (const field of ["answers", "rankings", "reasons", "voteCount", "guessCount"]) {
        assert.deepEqual(view.history[0][field], before.round[field]);
      }
      assert.equal(view.round.myVote, null);
      assert.equal(view.round.myGuess, null);
      assert.equal(view.round.myReason, "");
    }
  });

  for (const ended of [false, true])
    test(`현재 진행자만 ${ended ? "종료된" : "진행 중인"} 파티를 삭제할 수 있다`, async () => {
      const party = await api.partyWith(["구름"]);
      const {
        code,
        host,
        players: [next],
      } = party;
      await api.post("handOverHost", { code, memberId: next.view.memberId }, host);
      if (ended) await api.post("end", { code }, next.token);
      for (const token of ["", host, party.tvKey])
        assert.equal((await api.post("deleteParty", { code }, token)).status, 403);
      assert.equal((await api.post("deleteParty", { code }, next.token)).deleted, true);
      assert.equal(
        await api.DB.prepare("SELECT state FROM parties WHERE code = ?").bind(code).first(),
        null,
      );
      assert.equal((await api.get(code, { tvKey: party.tvKey })).status, 404);
      assert.equal(
        (await api.post("resume", { code, personalCode: next.recoveryCode })).status,
        404,
      );
    });
  test("마지막 질문도 공개 화면을 먼저 보여 주고, 진행자가 끝내면 1주일간 보관된다", async () => {
    const party = await api.partyWith(["가람"]);
    await api.queue(party, [people("Q")]);
    const roundId = await api.startNext(party);
    await api.post("vote", { code: party.code, roundId, answer: "가람" }, party.host);
    await api.post("lock", { code: party.code, roundId }, party.host);
    await api.post(
      "startGuess",
      { code: party.code, roundId, quizMode: "answer", target: 1 },
      party.host,
    );
    const revealed = await api.post("reveal", { code: party.code, roundId }, party.host);
    assert.equal(revealed.view.ended, false);
    assert.equal(revealed.view.round.phase, "reveal");
    const ended = await api.post("end", { code: party.code }, party.host);
    assert(ended.view.ended);
    assert.equal(ended.view.history[0].closedEarly, false, "공개된 질문은 그대로");
    assert(
      ended.view.expiresAt > Date.now() + 6 * DAY && ended.view.expiresAt < Date.now() + 8 * DAY,
    );
    const late = await api.post(
      "saveQueue",
      { code: party.code, questions: [], queueRevision: 2 },
      party.host,
    );
    assert.equal(late.error, "partyEnded");
  });

  test("중간에 끝내면 낸 응답만 집계하고 점수는 주지 않는다", async () => {
    const party = await api.partyWith(["친구"]);
    await api.queue(party, [people("Q1"), people("Q2")]);
    const roundId = await api.startNext(party);
    await api.post(
      "vote",
      { code: party.code, roundId, answer: "친구", reason: "여기까지 낸 이유" },
      party.host,
    );
    assert.equal(
      (await api.get(party.code, { token: party.host, history: true })).history.length,
      0,
    );

    const ended = await api.post("end", { code: party.code }, party.host);
    const [round] = ended.view.history;
    assert.equal(round.closedEarly, true);
    assert.equal(round.scored, false);
    assert.equal(round.reasons[0].text, "여기까지 낸 이유");
    assert(ended.view.scores.every((s) => s.score === 0));
    assert.equal(ended.view.queueCount, 1, "남은 질문은 진행하지 않음");
    const vote = await api.post(
      "vote",
      { code: party.code, roundId, answer: "친구" },
      party.players[0].token,
    );
    assert.equal(vote.error, "partyEnded");
  });

  test("보관 기간이 지나면 찾을 수 없다", async () => {
    const party = await api.partyWith([]);
    await api.DB.prepare("UPDATE parties SET expires_at = 0 WHERE code = ?").bind(party.code).run();
    assert.equal((await api.get(party.code)).error, "partyNotFound");
  });
});

describe("손님", () => {
  test("손님 응답에는 이름·점수·기록이 없다", async () => {
    const party = await api.partyWith(["가람", "나래"]);
    await api.queue(party, [people("Q")]);
    const roundId = await api.startNext(party);
    for (const player of party.players)
      await api.post("vote", { code: party.code, roundId, answer: "가람" }, player.token);
    await api.post("lock", { code: party.code, roundId }, party.host);
    await api.post(
      "startGuess",
      { code: party.code, roundId, quizMode: "answer", target: 1 },
      party.host,
    );
    await api.post("reveal", { code: party.code, roundId }, party.host);
    await api.post("end", { code: party.code }, party.host);

    const view = await api.get(party.code, { history: true });
    // status는 테스트 도우미가 붙인 값
    const keys = Object.keys(view).filter((key) => key !== "status");
    assert.deepEqual(keys.sort(), [
      "code",
      "ended",
      "expiresAt",
      "memberCount",
      "name",
      "needsPassword",
      "role",
    ]);
    assert.equal(view.role, "guest");
    assert.equal(view.ended, true);
    assert.equal(view.memberCount, 3);
    assert.equal(view.needsPassword, false);
    const text = JSON.stringify(view);
    for (const name of ["가람", "나래", "진행자"]) assert(!text.includes(name));
  });
});

describe("방 비밀번호", () => {
  test("비밀번호가 있으면 처음 입장 때만 묻는다", async () => {
    const party = await api.partyWith(["가람"], { password: "  우리집1234 " });
    assert.equal(party.players[0].status, 200, "앞뒤 공백은 지우고 비교");
    assert.equal((await api.get(party.code)).needsPassword, true);
    assert.equal((await api.get(party.code, { token: party.host })).hasPassword, true);

    const join = (body) => api.post("join", { code: party.code, ...body }, "", "5.5.5.1");
    assert.equal((await join({ name: "나래" })).error, "passwordRequired");
    assert.equal((await join({ name: "나래", password: "우리집12345" })).error, "wrongPassword");
    const joined = await join({ name: "나래", password: "우리집1234" });
    assert.equal(joined.status, 200);

    const resumed = await api.post("resume", {
      code: party.code,
      personalCode: joined.recoveryCode,
    });
    assert.equal(resumed.status, 200, "개인 코드로 돌아올 때는 묻지 않음");
    assert.equal(resumed.view.memberId, joined.view.memberId);
    const again = await api.post("join", { code: party.code, name: "나래" }, joined.token);
    assert.equal(again.status, 200, "같은 브라우저도 묻지 않음");
  });

  test("틀린 비밀번호는 15분에 10번까지", async () => {
    const party = await api.partyWith([], { password: "abcd" });
    const join = (password) =>
      api.post("join", { code: party.code, name: "나래", password }, "", "5.5.5.2");
    for (let i = 0; i < 10; i++) assert.equal((await join("zzzz")).error, "wrongPassword");
    assert.equal((await join("zzzz")).status, 429);
    assert.equal((await join("abcd")).status, 429, "맞는 비밀번호도 잠시 막힘");
  });

  test("맞는 비밀번호로 들어온 사람은 제한에 세지 않는다", async () => {
    const party = await api.partyWith([], { password: "abcd" });
    for (let i = 0; i < 12; i++) {
      const joined = await api.post(
        "join",
        { code: party.code, name: `친구${i}`, password: "abcd" },
        "",
        "5.5.5.3",
      );
      assert.equal(joined.status, 200);
    }
  });

  test("같은 와이파이에서 11명이 동시에 맞는 비밀번호로 입장한다", async (context) => {
    // 입장 전후의 실패가 같은 15분 구간에 속하도록 고정
    const now = Date.now();
    context.mock.method(Date, "now", () => now);
    const party = await api.partyWith([], { hostPlays: false, password: "abcd" });
    const join = (name, password) =>
      api.post("join", { code: party.code, name, password }, "", "5.5.5.3");
    assert.equal((await join("손님", "zzzz")).error, "wrongPassword");

    const names = Array.from({ length: 11 }, (_, index) => `친구${index + 1}`);
    const joined = await Promise.all(names.map((name) => join(name, "abcd")));
    assert.deepEqual(
      joined.map((response) => response.status),
      Array(11).fill(200),
    );
    const view = await api.get(party.code, { token: party.host });
    assert.deepEqual(view.members.map((member) => member.name).sort(), names.sort());

    for (let attempt = 0; attempt < 9; attempt++)
      assert.equal((await join("손님", "zzzz")).error, "wrongPassword");
    assert.equal((await join("손님", "abcd")).status, 429);
  });

  test("한꺼번에 보낸 추측 뒤에 섞인 맞는 비밀번호도 실패 한도를 넘으면 막힌다", async (context) => {
    const now = Date.now();
    context.mock.method(Date, "now", () => now);
    const party = await api.partyWith([], { hostPlays: false, password: "abcd" });
    const join = (name, password) =>
      api.post("join", { code: party.code, name, password }, "", "5.5.5.7");
    const guesses = Array.from({ length: 100 }, (_, index) =>
      join(`추측${index}`, `z${String(index).padStart(3, "0")}`),
    );
    const results = await Promise.all([...guesses, join("마지막", "abcd")]);
    assert.ok(results.slice(0, -1).every((result) => result.status !== 200));
    assert.equal(results.at(-1).status, 429);
    assert.equal((await api.get(party.code, { token: party.host })).members.length, 0);
  });

  test("공백만 있는 새 비밀번호를 거절하고 기존 비밀번호를 유지한다", async () => {
    const party = await api.partyWith([], { password: "abcd" });
    const result = await api.post(
      "setPassword",
      { code: party.code, password: "    " },
      party.host,
    );
    assert.equal(result.status, 400);
    assert.equal(result.error, "passwordLength");
    assert.equal((await api.get(party.code)).needsPassword, true);
    assert.equal(
      (await api.post("join", { code: party.code, name: "가람", password: "abcd" })).status,
      200,
    );
  });

  test("진행자는 비밀번호를 바꾸거나 없앨 수 있다", async () => {
    const party = await api.partyWith(["가람"], { password: "abcd" });
    const setPassword = (password, token = party.host) =>
      api.post("setPassword", { code: party.code, password }, token);
    assert.equal((await setPassword("efgh", party.players[0].token)).status, 403);
    assert.equal((await setPassword("    ", party.players[0].token)).error, "hostOnly");
    assert.equal((await setPassword("xy")).error, "passwordLength");

    assert.equal((await setPassword("efgh")).view.hasPassword, true);
    const join = (name, password) =>
      api.post("join", { code: party.code, name, password }, "", "5.5.5.4");
    assert.equal((await join("나래", "abcd")).error, "wrongPassword");
    assert.equal((await join("나래", "efgh")).status, 200);

    assert.equal((await setPassword("")).view.hasPassword, false);
    assert.equal((await api.get(party.code)).needsPassword, false);
    assert.equal((await join("다솜")).status, 200);
  });

  test("방을 만들 때 공백만 입력하면 거절하고 빈 값이나 생략은 허용한다", async () => {
    const create = (password) => api.post("create", { name: "파티", password }, "", "5.5.5.6");
    const blank = await create("    ");
    assert.equal(blank.error, "passwordLength");
    assert.equal(blank.status, 400);
    for (const password of ["", undefined]) {
      const created = await create(password);
      assert.equal(created.status, 200);
      assert.equal(created.view.hasPassword, false);
    }
  });

  test("4자 미만·20자 초과는 거절", async () => {
    const tooShort = await api.post("create", { name: "파티", password: "abc" }, "", "5.5.5.5");
    assert.equal(tooShort.error, "passwordLength");
    const tooLong = await api.post(
      "create",
      { name: "파티", password: "a".repeat(21) },
      "",
      "5.5.5.5",
    );
    assert.equal(tooLong.error, "passwordLength");
  });

  test("TV는 키가 맞아야 열린다", async () => {
    const party = await api.partyWith(["가람"]);
    const missing = await api.get(party.code, { tv: true });
    assert.equal(missing.status, 403);
    assert.equal(missing.error, "tvKeyInvalid");
    assert.equal((await api.get(party.code, { tvKey: "wrong" })).error, "tvKeyInvalid");

    const tv = await api.get(party.code, { tvKey: party.tvKey });
    assert.equal(tv.status, 200);
    assert.equal(tv.role, "screen");
    assert.equal(tv.tvKey, null);

    // 진행자 응답에만 키가 있음
    assert.equal(typeof party.tvKey, "string");
    assert.equal((await api.get(party.code, { token: party.host })).tvKey, party.tvKey);
    assert.equal((await api.get(party.code, { token: party.players[0].token })).tvKey, null);
    assert(!("tvKey" in (await api.get(party.code))), "손님에게는 없음");
  });
});

describe("강퇴", () => {
  const kick = (party, memberId, extra = {}, token = party.host) =>
    api.post("kick", { code: party.code, memberId, ...extra }, token);

  test("진행자만 강퇴할 수 있고, 진행 중 표는 지워진다", async () => {
    const party = await api.partyWith(["가람", "나래"]);
    const [garam, narae] = party.players;
    await api.queue(party, [people("Q")]);
    const roundId = await api.startNext(party);
    const vote = (token, answer) =>
      api.post("vote", { code: party.code, roundId, answer, reason: "그냥" }, token);
    await vote(party.host, "가람");
    await vote(garam.token, "나래");
    await vote(narae.token, "가람");

    const refused = await kick(party, narae.view.memberId, {}, garam.token);
    assert.equal(refused.status, 403);
    assert.equal(refused.error, "hostOnly");
    const refusedWithPassword = await kick(
      party,
      narae.view.memberId,
      { newPassword: "  " },
      garam.token,
    );
    assert.equal(refusedWithPassword.error, "hostOnly", "형식 검사보다 권한 검사가 먼저");

    const kicked = await kick(party, garam.view.memberId);
    assert.equal(kicked.status, 200);
    assert(!kicked.view.members.some((member) => member.name === "가람"));
    assert.equal(kicked.view.round.voteCount, 2, "가람이 낸 표는 빠짐");
    assert.equal(kicked.view.round.expectedCount, 2);
    assert(kicked.view.round.options.includes("가람"), "선택지는 그대로");
  });

  test("강퇴된 브라우저는 새 닉네임으로도 다시 못 들어온다", async () => {
    const party = await api.partyWith(["가람"]);
    const [garam] = party.players;
    // 다른 기기에서 이어하던 세션도 함께 막힘
    const resumed = await api.post("resume", {
      code: party.code,
      personalCode: garam.recoveryCode,
    });
    await kick(party, garam.view.memberId);

    for (const token of [garam.token, resumed.token]) {
      const seen = await api.get(party.code, { token });
      assert.equal(seen.status, 403);
      assert.equal(seen.error, "kicked");
    }
    const rejoined = await api.post("join", { code: party.code, name: "새이름" }, garam.token);
    assert.equal(rejoined.status, 403);
    assert.equal(rejoined.error, "kicked");
    const recovered = await api.post("resume", {
      code: party.code,
      personalCode: garam.recoveryCode,
    });
    assert.equal(recovered.error, "wrongPersonalCode");
  });

  test("종료하면 강퇴 명단에서 닉네임을 지우고 기존 세션 차단은 유지한다", async () => {
    const party = await api.partyWith(["가람"]);
    const [player] = party.players;
    const { code, host } = party;
    const readKicked = async () =>
      JSON.parse(
        await api.DB.prepare("SELECT state FROM parties WHERE code = ?").bind(code).first("state"),
      ).kicked;
    await kick(party, player.view.memberId);
    const [removed] = await readKicked();
    assert.equal(removed.name, "가람");
    assert.equal((await api.post("end", { code }, host)).status, 200);
    assert.deepEqual(await readKicked(), [{ ...removed, name: "" }]);
    assert.equal((await api.get(code, { token: player.token })).error, "kicked");
  });

  test("강퇴된 닉네임은 그 파티에서 다시 못 쓴다", async () => {
    const party = await api.partyWith(["가람"]);
    await kick(party, party.players[0].view.memberId);
    const again = await api.post("join", { code: party.code, name: "가람" });
    assert.equal(again.error, "nicknameTaken");
  });

  test("강퇴하며 비밀번호를 바꾸면 옛 비밀번호로는 못 들어온다", async () => {
    const party = await api.partyWith(["가람"], { password: "abcd" });
    const garamId = party.players[0].view.memberId;
    const tooShort = await kick(party, garamId, { newPassword: "xy" });
    assert.equal(tooShort.error, "passwordLength");
    const stillHere = await api.get(party.code, { token: party.host });
    assert(
      stillHere.members.some((member) => member.id === garamId),
      "실패하면 강퇴도 안 됨",
    );

    const kicked = await kick(party, garamId, { newPassword: "efgh" });
    assert.equal(kicked.view.hasPassword, true);
    const join = (name, password) =>
      api.post("join", { code: party.code, name, password }, "", "5.5.6.1");
    assert.equal((await join("나래", "abcd")).error, "wrongPassword");
    assert.equal((await join("나래", "efgh")).status, 200);
  });

  test("강퇴하며 공백만 있는 새 비밀번호를 보내면 강퇴와 변경을 모두 거절한다", async () => {
    const party = await api.partyWith(["가람"], { password: "abcd" });
    const [player] = party.players;
    const result = await kick(party, player.view.memberId, { newPassword: "    " });
    assert.equal(result.status, 400);
    assert.equal(result.error, "passwordLength");
    assert.equal(
      (await api.get(party.code, { token: player.token })).memberId,
      player.view.memberId,
    );
    assert.equal((await api.get(party.code)).needsPassword, true);
    assert.equal(
      (await api.post("join", { code: party.code, name: "나래", password: "abcd" })).status,
      200,
    );
  });

  test("진행자는 자기 자신을 강퇴할 수 없다", async () => {
    const party = await api.partyWith(["가람"]);
    assert.equal((await kick(party, party.hostId)).error, "cannotKickSelf");
  });
});

describe("진행자 바꾸기", () => {
  const handOver = (party, memberId, token = party.host) =>
    api.post("handOverHost", { code: party.code, memberId }, token);
  const propose = (party, candidateId, token) =>
    api.post("proposeHost", { code: party.code, candidateId }, token);
  const approve = (party, electionId, token) =>
    api.post("approveHost", { code: party.code, electionId }, token);
  const cancel = (party, electionId, token) =>
    api.post("cancelHostElection", { code: party.code, electionId }, token);
  const roleOf = async (party, token) => (await api.get(party.code, { token })).role;

  // 모두 투표하고 마감한 뒤 맞히기를 시작한 질문
  async function guessingRound(party) {
    await api.queue(party, [people("Q")]);
    const roundId = await api.startNext(party);
    for (const player of party.players)
      await api.post("vote", { code: party.code, roundId, answer: "가람" }, player.token);
    await api.post("lock", { code: party.code, roundId }, party.host);
    await api.post(
      "startGuess",
      { code: party.code, roundId, quizMode: "answer", target: 1 },
      party.host,
    );
    return roundId;
  }

  test("진행자는 맞히기 전까지 직접 넘길 수 있다", async () => {
    const party = await api.partyWith(["가람"]);
    const [garam] = party.players;
    const roundId = await guessingRound(party);
    assert.equal((await handOver(party, garam.view.memberId)).error, "handOverDuringGuess");
    assert.equal(
      (await handOver(party, party.hostId, garam.token)).error,
      "hostOnly",
      "참가자는 넘길 수 없음",
    );

    await api.post("reveal", { code: party.code, roundId }, party.host);
    assert.equal((await handOver(party, party.hostId)).error, "alreadyHost");
    const handed = await handOver(party, garam.view.memberId);
    assert.equal(handed.status, 200);
    assert.equal(handed.view.role, "member", "응답도 바뀐 역할로");
    assert.equal(handed.view.queue, null);
    assert.equal(await roleOf(party, garam.token), "host");
  });

  test("참가자 목록에 지금 진행자가 표시된다 (후보에서 빼려고)", async () => {
    const party = await api.partyWith(["가람"]);
    const [garam] = party.players;
    const hostFlags = async (token) =>
      (await api.get(party.code, { token })).members.map((member) => [member.name, member.isHost]);
    assert.deepEqual(await hostFlags(garam.token), [
      ["진행자", true],
      ["가람", false],
    ]);
    await handOver(party, garam.view.memberId);
    assert.deepEqual(await hostFlags(garam.token), [
      ["진행자", false],
      ["가람", true],
    ]);
    const guest = await api.get(party.code);
    assert.equal(guest.members, undefined, "손님 응답은 그대로");
  });

  test("진행자가 바뀌면 예전 진행자 토큰은 참가자 또는 손님이 된다", async () => {
    // 함께 참여한 진행자: 참가자로 남음 (다른 기기 세션·개인 코드도 참가자로)
    const playing = await api.partyWith(["가람"]);
    const [garam] = playing.players;
    const hostSession = await api.post("resume", {
      code: playing.code,
      personalCode: playing.hostCode,
    });
    assert.equal(hostSession.view.role, "host");
    await handOver(playing, garam.view.memberId);

    for (const token of [playing.host, hostSession.token]) {
      const seen = await api.get(playing.code, { token });
      assert.equal(seen.role, "member");
      assert.equal(seen.memberId, playing.hostId);
      assert.equal(seen.tvKey, null);
    }
    assert.equal(await roleOf(playing, garam.token), "host");
    const newHost = await api.post("resume", {
      code: playing.code,
      personalCode: garam.recoveryCode,
    });
    assert.equal(newHost.view.role, "host");
    assert.equal(newHost.view.memberId, garam.view.memberId);
    const oldHost = await api.post("resume", {
      code: playing.code,
      personalCode: playing.hostCode,
    });
    assert.equal(oldHost.view.role, "member");

    // 참여하지 않은 진행자: 손님이 되고 진행자 개인 코드는 무효
    const watching = await api.partyWith(["가람"], { hostPlays: false });
    const [player] = watching.players;
    await handOver(watching, player.view.memberId);
    assert.equal(await roleOf(watching, watching.host), "guest");
    assert.equal(await roleOf(watching, player.token), "host");
    const resumed = await api.post("resume", {
      code: watching.code,
      personalCode: watching.hostCode,
    });
    assert.equal(resumed.error, "wrongPersonalCode");
    assert.equal(
      (await api.post("resume", { code: watching.code, personalCode: player.recoveryCode })).view
        .role,
      "host",
    );
  });

  test("새 진행자가 개인 코드를 새로 만들면 예전 코드는 진행자로 못 돌아온다", async () => {
    const party = await api.partyWith(["가람"]);
    const [garam] = party.players;
    await handOver(party, garam.view.memberId);
    const reissued = await api.post("issueRecovery", { code: party.code }, garam.token);
    assert.equal(
      (await api.post("resume", { code: party.code, personalCode: garam.recoveryCode })).error,
      "wrongPersonalCode",
    );
    assert.equal(
      (await api.post("resume", { code: party.code, personalCode: reissued.recoveryCode })).view
        .role,
      "host",
    );
  });

  test("진행 권한을 받고 넘겨도 최근 이어하기 세션 다섯 개만 남긴다", async () => {
    const party = await api.partyWith(["가람"]);
    const [garam] = party.players;
    const sessions = [];
    async function resume() {
      const response = await api.post("resume", {
        code: party.code,
        personalCode: garam.recoveryCode,
      });
      assert.equal(response.status, 200);
      sessions.push(response.token);
    }
    for (let index = 0; index < 5; index++) await resume();
    await handOver(party, garam.view.memberId);
    await resume();
    assert.equal(await roleOf(party, sessions[0]), "guest");
    assert.equal(await roleOf(party, sessions[1]), "host");
    await handOver(party, party.hostId, sessions.at(-1));
    assert.equal(await roleOf(party, sessions[0]), "guest");
    for (const token of sessions.slice(1)) assert.equal(await roleOf(party, token), "member");
    assert.equal(await roleOf(party, garam.token), "member");
    await handOver(party, garam.view.memberId);
    assert.equal(await roleOf(party, sessions[0]), "guest");
    assert.equal(await roleOf(party, sessions[1]), "host");
  });

  test("과반이 찬성하면 바뀐다", async () => {
    // 진행자 포함 4명 → 3명이 찬성해야 함
    const party = await api.partyWith(["가람", "나래", "다솜"]);
    const [garam, narae, dasom] = party.players;
    const proposed = await propose(party, narae.view.memberId, garam.token);
    assert.equal(proposed.status, 200);
    const election = proposed.view.hostElection;
    assert.equal(election.candidateName, "나래");
    assert.equal(election.proposerName, "가람");
    assert.equal(election.approvals, 1, "제안한 사람은 찬성");
    assert.equal(election.needed, 3);
    assert.equal(election.isProposer, true);
    assert.equal(election.approvedByMe, true);
    assert.equal(election.canApprove, false);
    assert.equal((await propose(party, dasom.view.memberId, dasom.token)).error, "electionOpen");

    // TV와 손님에게는 보이지 않음
    assert.equal((await api.get(party.code, { tvKey: party.tvKey })).hostElection, null);
    assert(!("hostElection" in (await api.get(party.code))));

    const second = await approve(party, election.id, dasom.token);
    assert.equal(second.view.hostElection.approvals, 2);
    assert.equal(await roleOf(party, narae.token), "member");
    const nareaSees = (await api.get(party.code, { token: narae.token })).hostElection;
    assert.equal(nareaSees.canApprove, true);
    assert.equal(nareaSees.isProposer, false);

    const third = await approve(party, election.id, party.host);
    assert.equal(third.status, 200);
    assert.equal(third.view.role, "member", "함께 참여한 진행자는 참가자로");
    assert.equal(third.view.hostElection, null, "바뀌면 제안은 사라짐");
    assert.equal(await roleOf(party, narae.token), "host");
  });

  test("진행자는 제안을 거절할 수 있다", async () => {
    const party = await api.partyWith(["가람", "나래"]);
    const [garam, narae] = party.players;
    assert.equal(
      (await propose(party, garam.view.memberId, "")).error,
      "joinFirst",
      "손님은 제안 못 함",
    );
    const { id } = (await propose(party, garam.view.memberId, garam.token)).view.hostElection;
    assert.equal((await cancel(party, id, narae.token)).status, 403, "다른 참가자는 못 없앰");

    const rejected = await cancel(party, id, party.host);
    assert.equal(rejected.status, 200);
    assert.equal(rejected.view.hostElection, null);
    assert.equal((await approve(party, id, narae.token)).error, "electionClosed");

    // 제안한 사람도 취소할 수 있음
    const again = (await propose(party, garam.view.memberId, garam.token)).view.hostElection;
    assert.equal((await cancel(party, again.id, garam.token)).view.hostElection, null);
  });

  test("과반을 채우는 찬성이 동시에 도착해도 진행자는 한 번만 바뀐다", async () => {
    const party = await api.partyWith(["가람", "나래"]);
    const [garam, narae] = party.players;
    const { id } = (await propose(party, narae.view.memberId, garam.token)).view.hostElection;
    const results = await Promise.all([
      approve(party, id, party.host),
      approve(party, id, narae.token),
    ]);
    assert.equal(results.filter((result) => result.status === 200).length, 1);
    assert.equal(results.filter((result) => result.error === "electionClosed").length, 1);
    const view = await api.get(party.code, { token: narae.token });
    assert.equal(view.role, "host");
    assert.equal(view.hostElection, null);
    assert.equal(await roleOf(party, party.host), "member");
  });

  test("후보가 강퇴되면 다른 사람이 연 제안도 닫힌다", async () => {
    const party = await api.partyWith(["가람", "나래"]);
    const [garam, narae] = party.players;
    const { id } = (await propose(party, narae.view.memberId, garam.token)).view.hostElection;
    const kicked = await api.post(
      "kick",
      { code: party.code, memberId: narae.view.memberId },
      party.host,
    );
    assert.equal(kicked.view.hostElection, null);
    assert.equal((await approve(party, id, party.host)).error, "electionClosed");
    assert.equal(await roleOf(party, party.host), "host");
  });

  test("기준 인원은 제안 시점으로 고정된다", async () => {
    const party = await api.partyWith(["가람", "나래"]);
    const [garam] = party.players;
    const { id } = (await propose(party, garam.view.memberId, garam.token)).view.hostElection;
    const late = await api.post("join", { code: party.code, name: "다솜" });
    assert.equal(late.view.hostElection.needed, 2);
    assert.equal(late.view.hostElection.canApprove, false);
    assert.equal((await approve(party, id, late.token)).error, "notInElection");
    assert.equal((await approve(party, "other", party.players[1].token)).error, "electionClosed");
  });

  test("강퇴된 사람의 찬성은 빠진다", async () => {
    // 진행자 포함 5명 → 3명이 찬성해야 함
    const party = await api.partyWith(["가람", "나래", "다솜", "라온"]);
    const [garam, narae, dasom, raon] = party.players;
    const { id } = (await propose(party, narae.view.memberId, garam.token)).view.hostElection;
    await approve(party, id, dasom.token);
    const kicked = await api.post(
      "kick",
      { code: party.code, memberId: dasom.view.memberId },
      party.host,
    );
    assert.equal(kicked.view.hostElection.approvals, 1);

    const approved = await approve(party, id, raon.token);
    assert.equal(approved.view.hostElection.approvals, 2);
    assert.equal(await roleOf(party, narae.token), "member");

    // 제안한 사람이 강퇴되면 제안이 사라짐
    const gone = await api.post(
      "kick",
      { code: party.code, memberId: garam.view.memberId },
      party.host,
    );
    assert.equal(gone.view.hostElection, null);
  });

  test("10분이 지나면 제안이 사라진다", async () => {
    const party = await api.partyWith(["가람", "나래"]);
    const [garam, narae] = party.players;
    const { id } = (await propose(party, garam.view.memberId, garam.token)).view.hostElection;
    await api.DB.prepare(
      "UPDATE parties SET state = json_set(state, '$.hostElection.openedAt', ?) WHERE code = ?",
    )
      .bind(Date.now() - 11 * 60_000, party.code)
      .run();
    assert.equal((await api.get(party.code, { token: narae.token })).hostElection, null);
    assert.equal((await approve(party, id, narae.token)).error, "electionClosed");
    assert.equal((await propose(party, narae.view.memberId, narae.token)).status, 200);
  });

  test("진행자가 사라져도 투표로 바꾼 새 진행자가 공개까지 진행한다", async () => {
    const party = await api.partyWith(["가람", "나래"], { hostPlays: false });
    const [garam, narae] = party.players;
    const roundId = await guessingRound(party);
    // 진행자 폰이 꺼짐: 남은 두 사람이 투표로 바꿈
    const { id } = (await propose(party, garam.view.memberId, garam.token)).view.hostElection;
    const approved = await approve(party, id, narae.token);
    assert.equal(approved.view.role, "member");
    const revealed = await api.post("reveal", { code: party.code, roundId }, garam.token);
    assert.equal(revealed.status, 200);
    assert.equal(revealed.view.role, "host");
    assert.equal(revealed.view.round.phase, "reveal");
  });
});

describe("다른 기기에서 이어하기", () => {
  test("개인 코드로 같은 사람·같은 답으로 돌아오고, 원래 브라우저도 계속 쓸 수 있다", async () => {
    const party = await api.partyWith(["서연"]);
    const [player] = party.players;
    await api.queue(party, [people("Q")]);
    const roundId = await api.startNext(party);
    await api.post(
      "vote",
      { code: party.code, roundId, answer: "진행자", reason: "복구 확인" },
      player.token,
    );

    const resumed = await api.post("resume", {
      code: party.code,
      personalCode: player.recoveryCode.toLowerCase(),
    });
    assert.equal(resumed.view.memberId, player.view.memberId);
    assert.equal(resumed.view.round.myVote, "진행자");
    assert.equal(resumed.view.round.myReason, "복구 확인");
    assert.equal((await api.get(party.code, { token: player.token })).role, "member");
  });

  test("진행자도 개인 코드로 진행 권한까지 되찾는다", async () => {
    const party = await api.partyWith([]);
    const formatted = `${party.hostCode.slice(0, 5)}-${party.hostCode.slice(5)}`;
    const resumed = await api.post("resume", { code: party.code, personalCode: formatted });
    assert.equal(resumed.view.role, "host");
    assert.notEqual(resumed.token, party.host);
  });

  test("개인 코드를 새로 만들면 예전 코드는 더 이상 안 된다", async () => {
    const party = await api.partyWith(["서연"]);
    const [player] = party.players;
    assert.equal((await api.post("issueRecovery", { code: party.code })).status, 403);
    const reissued = await api.post("issueRecovery", { code: party.code }, player.token);
    assert.equal(
      (await api.post("resume", { code: party.code, personalCode: player.recoveryCode })).error,
      "wrongPersonalCode",
    );
    assert.equal(
      (await api.post("resume", { code: party.code, personalCode: reissued.recoveryCode })).status,
      200,
    );
  });

  test("응답에 해시나 개인 코드가 섞여 나가지 않는다", async () => {
    const party = await api.partyWith(["서연"]);
    const text = JSON.stringify(await api.get(party.code, { token: party.host }));
    assert(!text.includes(party.hostCode));
    assert(!text.includes("Hash"));
  });

  test("틀린 코드를 너무 많이 넣으면 15분간 막힌다", async () => {
    const party = await api.partyWith([]);
    for (let i = 0; i < 8; i++) {
      const wrong = await api.post(
        "resume",
        { code: party.code, personalCode: "AAAAAAAAAA" },
        "",
        "9.9.9.9",
      );
      assert.equal(wrong.error, "wrongPersonalCode");
    }
    const blocked = await api.post(
      "resume",
      { code: party.code, personalCode: "AAAAAAAAAA" },
      "",
      "9.9.9.9",
    );
    assert.equal(blocked.status, 429);
  });

  test("자기 코드로 성공해도 틀린 시도 기록은 지워지지 않는다", async () => {
    const party = await api.partyWith(["서연"]);
    const [player] = party.players;
    const resume = (personalCode) =>
      api.post("resume", { code: party.code, personalCode }, "", "8.8.8.8");
    for (let i = 0; i < 7; i++) await resume("AAAAAAAAAA");
    assert.equal((await resume(player.recoveryCode)).status, 200);
    assert.equal((await resume("AAAAAAAAAA")).error, "wrongPersonalCode");
    assert.equal((await resume("AAAAAAAAAA")).status, 429);
  });

  test("같은 개인 코드로 12번 차례로 복귀해도 실패 한도에 걸리지 않는다", async () => {
    const party = await api.partyWith(["서연"]);
    const personalCode = party.players[0].recoveryCode;
    for (let i = 0; i < 12; i++) {
      const resumed = await api.post("resume", { code: party.code, personalCode }, "", "7.7.7.7");
      assert.equal(resumed.status, 200);
    }
  });

  test("같은 와이파이에서 12명이 동시에 자기 코드로 이어할 수 있다", async (context) => {
    const now = Date.now();
    context.mock.method(Date, "now", () => now);
    const names = Array.from({ length: 12 }, (_, index) => `친구${index + 1}`);
    const party = await api.partyWith(names);
    const resume = (personalCode) =>
      api.post("resume", { code: party.code, personalCode }, "", "7.7.7.7");
    assert.equal((await resume("짧음")).error, "wrongPersonalCode");

    const resumed = await Promise.all(party.players.map((player) => resume(player.recoveryCode)));
    assert.deepEqual(
      resumed.map((response) => response.status),
      names.map(() => 200),
    );
    const views = await Promise.all(resumed.map(({ token }) => api.get(party.code, { token })));
    assert.deepEqual(
      views.map((view) => view.memberId),
      party.players.map((player) => player.view.memberId),
    );

    for (let i = 0; i < 7; i++) assert.equal((await resume("짧음")).error, "wrongPersonalCode");
    const blocked = await resume(party.hostCode);
    assert.equal(blocked.status, 429);
    assert.equal(blocked.error, "tooManyAttempts");
  });
});

describe("서버 관리", () => {
  test("정기 작업이 기간 지난 파티와 시도 기록을 지운다", async () => {
    await api.DB.prepare(
      "INSERT INTO parties (code, state, revision, expires_at) VALUES ('OLD000', '{}', 0, 1)",
    ).run();
    await api.DB.prepare(
      "INSERT INTO rate_limits (id, attempts, expires_at) VALUES ('old', 3, 1)",
    ).run();
    const { deleteExpired } = await load("lib/server/store.ts");
    await deleteExpired();
    assert.equal(
      await api.DB.prepare("SELECT code FROM parties WHERE code = 'OLD000'").first(),
      null,
    );
    assert.equal(await api.DB.prepare("SELECT id FROM rate_limits WHERE id = 'old'").first(), null);
  });

  test("요청 제한 키는 같은 구간과 IP여도 서버 비밀키마다 다르다", async (t) => {
    const now = Date.now();
    t.mock.method(Date, "now", () => now);
    const ip = "192.0.2.99";
    const count = async () =>
      await api.DB.prepare("SELECT COUNT(*) AS n FROM rate_limits").first("n");
    const initial = await count();
    try {
      for (const secret of ["one", "one", "two"]) {
        globalThis.testEnv.RATE_LIMIT_SECRET = secret;
        assert.equal((await api.post("create", { name: "구름" }, "", ip)).status, 200);
      }
      assert.equal(await count(), initial + 2);
    } finally {
      delete globalThis.testEnv.RATE_LIMIT_SECRET;
    }
  });

  test("같은 IP에서 15분에 20개 넘게 만들 수 없다", async (t) => {
    // 실제 시계가 15분 경계를 지나더라도 같은 구간에서 검사한다.
    let now = Math.floor(Date.now() / 900_000) * 900_000;
    t.mock.method(Date, "now", () => now);
    const create = (ip) => api.post("create", { name: "파티" }, "", ip);
    for (let i = 0; i < 20; i++) assert.equal((await create("2.2.2.2")).status, 200);
    assert.equal((await create("2.2.2.2")).error, "tooManyParties");
    assert.equal((await create("3.3.3.3")).status, 200);
    now += 900_000;
    assert.equal((await create("2.2.2.2")).status, 200);
  });

  test("잘못된 요청에는 내부 정보 없이 오류 코드만 돌려준다", async () => {
    const response = await api.POST(
      new Request("http://localhost/api/party", { method: "POST", body: "{not json" }),
    );
    assert.deepEqual(await response.json(), { error: "badRequest" });
    assert.equal((await api.post("create", { name: "" })).error, "partyNameRequired");
    // 객체가 아닌 JSON도 500이 아니라 400
    for (const body of ["null", "[]", "3"]) {
      const notObject = await api.POST(
        new Request("http://localhost/api/party", { method: "POST", body }),
      );
      assert.equal(notObject.status, 400, body);
    }
  });

  test("본문 크기는 글자 수가 아니라 바이트로 잰다", async () => {
    // 한글 5만 자 = 15만 바이트 (Content-Length 없이)
    const body = JSON.stringify({ action: "create", name: "가".repeat(50_000) });
    const stream = new Blob([body]).stream();
    const response = await api.POST(
      new Request("http://localhost/api/party", { method: "POST", body: stream, duplex: "half" }),
    );
    assert.equal((await response.json()).error, "bodyTooLarge");
  });

  test("D1 행 한도에 가까워지면 저장하지 않고 알려 준다", async () => {
    const party = await api.partyWith(["가람"]);
    const stored = await api.DB.prepare("SELECT state FROM parties WHERE code = ?")
      .bind(party.code)
      .first();
    const state = JSON.parse(stored.state);
    state.name = "가".repeat(640_000);
    await api.DB.prepare("UPDATE parties SET state = ? WHERE code = ?")
      .bind(JSON.stringify(state), party.code)
      .run();
    const tooBig = await api.post("join", { code: party.code, name: "나래" });
    assert.equal(tooBig.status, 413);
    assert.equal(tooBig.error, "partyTooBig");
  });
});
