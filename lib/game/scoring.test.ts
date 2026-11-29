/// <reference types="vitest/globals" />
import {
  countedQuestions,
  rankPlayers,
  type QuizResultsInput,
} from "./scoring";

// Two questions: the correct option is 1 for the first, 2 for the second.
const base: Omit<QuizResultsInput, "scoringMode" | "answers"> = {
  answerSeconds: 10,
  correctOptions: [1, 2],
  playerIds: ["ann", "bob", "cleo"],
};

const answer = (
  playerId: string,
  questionNumber: number,
  option: number,
  elapsedMs: number,
) => ({ playerId, questionNumber, option, elapsedMs });

describe("rankPlayers, Most correct", () => {
  it("ranks by number of correct answers", () => {
    const ranked = rankPlayers({
      ...base,
      scoringMode: "most_correct",
      answers: [
        answer("ann", 0, 1, 9000),
        answer("bob", 0, 1, 1000),
        answer("bob", 1, 2, 1000),
        answer("cleo", 0, 3, 500),
      ],
    });
    expect(ranked.map((r) => [r.playerId, r.place, r.correctCount])).toEqual([
      ["bob", 1, 2],
      ["ann", 2, 1],
      ["cleo", 3, 0],
    ]);
  });

  it("breaks ties with the lowest total time on correct answers", () => {
    const ranked = rankPlayers({
      ...base,
      scoringMode: "most_correct",
      answers: [
        answer("ann", 0, 1, 3000),
        answer("bob", 0, 1, 2000),
        // A wrong answer's time does not count.
        answer("bob", 1, 0, 9000),
      ],
    });
    expect(ranked.map((r) => [r.playerId, r.place, r.correctTimeMs])).toEqual([
      ["bob", 1, 2000],
      ["ann", 2, 3000],
      ["cleo", 3, 0],
    ]);
  });

  it("lets players with the same count and time share the place", () => {
    const ranked = rankPlayers({
      ...base,
      scoringMode: "most_correct",
      answers: [answer("ann", 0, 1, 2000), answer("bob", 0, 1, 2000)],
    });
    expect(ranked.map((r) => [r.playerId, r.place])).toEqual([
      ["ann", 1],
      ["bob", 1],
      ["cleo", 3],
    ]);
  });

  it("puts players who never answered last, sharing the place", () => {
    const ranked = rankPlayers({
      ...base,
      scoringMode: "most_correct",
      answers: [],
    });
    expect(ranked.map((r) => r.place)).toEqual([1, 1, 1]);
    expect(ranked.every((r) => r.correctCount === 0)).toBe(true);
  });
});

describe("rankPlayers, Speed", () => {
  it("gives 1,000 for an instant answer and 500 at the time limit", () => {
    const ranked = rankPlayers({
      ...base,
      scoringMode: "speed",
      answers: [answer("ann", 0, 1, 0), answer("bob", 0, 1, 10000)],
    });
    expect(ranked.map((r) => [r.playerId, r.points])).toEqual([
      ["ann", 1000],
      ["bob", 500],
      ["cleo", 0],
    ]);
  });

  it("adds up points over questions and ranks by them", () => {
    const ranked = rankPlayers({
      ...base,
      scoringMode: "speed",
      answers: [
        // ann: one fast correct answer.
        answer("ann", 0, 1, 0),
        // bob: two slow correct answers, more points in total.
        answer("bob", 0, 1, 8000),
        answer("bob", 1, 2, 8000),
      ],
    });
    expect(ranked.map((r) => [r.playerId, r.place, r.points])).toEqual([
      ["bob", 1, 1200],
      ["ann", 2, 1000],
      ["cleo", 3, 0],
    ]);
  });

  it("gives no points for wrong answers", () => {
    const ranked = rankPlayers({
      ...base,
      scoringMode: "speed",
      answers: [answer("ann", 0, 0, 0)],
    });
    expect(ranked.find((r) => r.playerId === "ann")?.points).toBe(0);
  });

  it("lets players with the same points share the place", () => {
    const ranked = rankPlayers({
      ...base,
      scoringMode: "speed",
      answers: [answer("ann", 0, 1, 5000), answer("cleo", 0, 1, 5000)],
    });
    expect(ranked.map((r) => [r.playerId, r.place])).toEqual([
      ["ann", 1],
      ["cleo", 1],
      ["bob", 3],
    ]);
  });
});

describe("rankPlayers, unexpected input", () => {
  it("ignores answers from players who did not take part", () => {
    const ranked = rankPlayers({
      ...base,
      scoringMode: "most_correct",
      answers: [answer("zed", 0, 1, 100)],
    });
    expect(ranked.map((r) => r.playerId)).toEqual(["ann", "bob", "cleo"]);
  });

  it("counts only the first answer per player and question", () => {
    const ranked = rankPlayers({
      ...base,
      scoringMode: "most_correct",
      answers: [answer("ann", 0, 0, 100), answer("ann", 0, 1, 200)],
    });
    expect(ranked.find((r) => r.playerId === "ann")?.correctCount).toBe(0);
  });

  it("ignores answers to questions that do not exist", () => {
    const ranked = rankPlayers({
      ...base,
      scoringMode: "most_correct",
      answers: [answer("ann", 5, 1, 100)],
    });
    expect(ranked.find((r) => r.playerId === "ann")?.correctCount).toBe(0);
  });
});

describe("rankPlayers, voided questions", () => {
  it("ignores answers to a voided question in Most correct", () => {
    const ranked = rankPlayers({
      ...base,
      scoringMode: "most_correct",
      voidedQuestions: [0],
      answers: [
        // ann was right on the voided question only.
        answer("ann", 0, 1, 1000),
        answer("bob", 1, 2, 5000),
      ],
    });
    expect(ranked.map((r) => [r.playerId, r.place, r.correctCount])).toEqual([
      ["bob", 1, 1],
      ["ann", 2, 0],
      ["cleo", 2, 0],
    ]);
  });

  it("gives no points for a voided question in Speed", () => {
    const ranked = rankPlayers({
      ...base,
      scoringMode: "speed",
      voidedQuestions: [1],
      answers: [answer("ann", 0, 1, 0), answer("ann", 1, 2, 0)],
    });
    expect(ranked.find((r) => r.playerId === "ann")?.points).toBe(1000);
  });

  it("does not count a voided question's time in the tie break", () => {
    const ranked = rankPlayers({
      ...base,
      scoringMode: "most_correct",
      voidedQuestions: [1],
      answers: [
        answer("ann", 0, 1, 2000),
        answer("bob", 0, 1, 2000),
        answer("bob", 1, 2, 100),
      ],
    });
    expect(ranked.slice(0, 2).map((r) => [r.playerId, r.place])).toEqual([
      ["ann", 1],
      ["bob", 1],
    ]);
  });
});

describe("countedQuestions", () => {
  it("leaves out voided questions", () => {
    expect(countedQuestions(10, [])).toBe(10);
    expect(countedQuestions(10, [2, 7])).toBe(8);
  });

  it("ignores duplicates and question numbers outside the quiz", () => {
    expect(countedQuestions(10, [2, 2, 12, -1])).toBe(9);
  });
});
