/// <reference types="vitest/globals" />
import { findAwards, type Award, type AwardsInput } from "./awards";

// Four questions. The correct options are 0, 1, 2, 3.
const correctOptions = [0, 1, 2, 3];
const playerIds = ["ann", "bob", "cleo"];

const answer = (
  playerId: string,
  questionNumber: number,
  option: number,
  elapsedMs = 1000,
) => ({ playerId, questionNumber, option, elapsedMs });

// Shorthand: a correct and a wrong answer.
const right = (playerId: string, q: number, elapsedMs = 1000) =>
  answer(playerId, q, correctOptions[q], elapsedMs);
const wrong = (playerId: string, q: number) =>
  answer(playerId, q, (correctOptions[q] + 1) % 4);

function awards(input: Partial<AwardsInput>) {
  return findAwards({ correctOptions, playerIds, answers: [], ...input });
}

function award<K extends Award["kind"]>(list: Award[], kind: K) {
  return list.find((a) => a.kind === kind) as
    Extract<Award, { kind: K }> | undefined;
}

describe("fastest correct answer", () => {
  it("goes to the quickest correct answer, not the quickest answer", () => {
    const list = awards({
      answers: [
        answer("ann", 0, 3, 100), // wrong, so it does not count
        right("bob", 1, 800),
        right("cleo", 2, 1200),
      ],
    });
    expect(award(list, "fastest")).toEqual({
      kind: "fastest",
      playerIds: ["bob"],
      questionNumber: 1,
      elapsedMs: 800,
    });
  });

  it("is shared on a tie", () => {
    const list = awards({
      answers: [right("ann", 0, 500), right("cleo", 3, 500)],
    });
    expect(award(list, "fastest")?.playerIds).toEqual(["ann", "cleo"]);
  });

  it("is not given when nobody was right", () => {
    expect(
      award(awards({ answers: [wrong("ann", 0)] }), "fastest"),
    ).toBeUndefined();
  });
});

describe("longest streak", () => {
  it("counts correct answers in a row", () => {
    const list = awards({
      answers: [
        right("ann", 0),
        right("ann", 1),
        wrong("ann", 2),
        right("ann", 3),
        right("bob", 1),
        right("bob", 2),
        right("bob", 3),
      ],
    });
    expect(award(list, "streak")).toEqual({
      kind: "streak",
      playerIds: ["bob"],
      length: 3,
    });
  });

  it("is broken by a missing answer", () => {
    const list = awards({
      answers: [right("ann", 0), right("ann", 2), right("ann", 3)],
    });
    expect(award(list, "streak")?.length).toBe(2);
  });

  it("is not broken by a voided question", () => {
    const list = awards({
      voidedQuestions: [1],
      answers: [right("ann", 0), wrong("ann", 1), right("ann", 2)],
    });
    expect(award(list, "streak")).toEqual({
      kind: "streak",
      playerIds: ["ann"],
      length: 2,
    });
  });

  it("needs at least two in a row", () => {
    const list = awards({ answers: [right("ann", 0), right("bob", 2)] });
    expect(award(list, "streak")).toBeUndefined();
  });
});

describe("most missed question", () => {
  it("is the question the most players got wrong or skipped", () => {
    const list = awards({
      answers: [
        right("ann", 0),
        right("bob", 0),
        right("ann", 1),
        wrong("bob", 1),
        // Question 2: nobody right (cleo did not answer at all).
        wrong("ann", 2),
        wrong("bob", 2),
        right("ann", 3),
        right("bob", 3),
        right("cleo", 3),
      ],
    });
    expect(award(list, "most_missed")).toEqual({
      kind: "most_missed",
      questionNumber: 2,
      missed: 3,
      players: 3,
    });
  });

  it("is not given when everyone was right on everything", () => {
    const answers = playerIds.flatMap((id) =>
      [0, 1, 2, 3].map((q) => right(id, q)),
    );
    expect(award(awards({ answers }), "most_missed")).toBeUndefined();
  });

  it("leaves out voided questions", () => {
    const list = awards({
      correctOptions: [0, 1],
      voidedQuestions: [0],
      answers: [right("ann", 1), right("bob", 1)],
    });
    expect(award(list, "most_missed")?.questionNumber).toBe(1);
  });
});

describe("only one right", () => {
  it("lists each player who alone got a question right", () => {
    const list = awards({
      answers: [
        right("ann", 0),
        wrong("bob", 0),
        right("ann", 2),
        right("bob", 3),
        right("cleo", 3),
        right("cleo", 1),
      ],
    });
    expect(list.filter((a) => a.kind === "only_one_right")).toEqual([
      { kind: "only_one_right", playerId: "ann", questionNumbers: [0, 2] },
      { kind: "only_one_right", playerId: "cleo", questionNumbers: [1] },
    ]);
  });

  it("is not given with fewer than three players", () => {
    const list = awards({
      playerIds: ["ann", "bob"],
      answers: [right("ann", 0), wrong("bob", 0)],
    });
    expect(list.some((a) => a.kind === "only_one_right")).toBe(false);
  });

  it("ignores a voided question", () => {
    const list = awards({ voidedQuestions: [0], answers: [right("ann", 0)] });
    expect(list.some((a) => a.kind === "only_one_right")).toBe(false);
  });
});

describe("unexpected input", () => {
  it("ignores answers from players who did not take part", () => {
    const list = awards({ answers: [right("zed", 0, 1)] });
    expect(award(list, "fastest")).toBeUndefined();
  });

  it("counts only the first answer per player and question", () => {
    const list = awards({ answers: [wrong("ann", 0), right("ann", 0, 1)] });
    expect(award(list, "fastest")).toBeUndefined();
  });

  it("gives no awards to a quiz without players", () => {
    expect(awards({ playerIds: [] })).toEqual([]);
  });
});
