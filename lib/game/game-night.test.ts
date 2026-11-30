/// <reference types="vitest/globals" />
import { placementPoints, rankGameNight } from "./game-night";
import type { QuizResultsInput, ScoredAnswer } from "./scoring";

const answer = (
  playerId: string,
  questionNumber: number,
  option: number,
  elapsedMs = 1000,
): ScoredAnswer => ({ playerId, questionNumber, option, elapsedMs });

/** A Most correct quiz with two questions whose correct option is 0. */
function quiz(
  playerIds: string[],
  answers: ScoredAnswer[],
  voidedQuestions: number[] = [],
): QuizResultsInput {
  return {
    scoringMode: "most_correct",
    answerSeconds: 10,
    correctOptions: [0, 0],
    playerIds,
    answers,
    voidedQuestions,
  };
}

describe("placementPoints", () => {
  it("gives 10/8/6/5/4/3/2/1 and 0 below eighth place", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 20].map(placementPoints)).toEqual([
      10, 8, 6, 5, 4, 3, 2, 1, 0, 0,
    ]);
  });
});

describe("rankGameNight", () => {
  it("adds up placement points over quizzes", () => {
    const ranked = rankGameNight([
      // ann wins, bob second.
      quiz(["ann", "bob"], [answer("ann", 0, 0), answer("ann", 1, 0)]),
      // bob wins, ann second.
      quiz(["ann", "bob"], [answer("bob", 0, 0)]),
      // bob wins again.
      quiz(["ann", "bob"], [answer("bob", 0, 0)]),
    ]);
    expect(ranked.map((r) => [r.playerId, r.place, r.points])).toEqual([
      ["bob", 1, 28],
      ["ann", 2, 26],
    ]);
    expect(ranked.map((r) => r.quizPlaces)).toEqual([
      [2, 1, 1],
      [1, 2, 2],
    ]);
  });

  it("gives tied players the points of their shared place", () => {
    const ranked = rankGameNight([
      quiz(["ann", "bob", "cleo"], [answer("ann", 0, 0), answer("bob", 0, 0)]),
    ]);
    expect(ranked.map((r) => [r.playerId, r.place, r.points])).toEqual([
      ["ann", 1, 10],
      ["bob", 1, 10],
      ["cleo", 3, 6],
    ]);
  });

  it("counts correct answers and questions only for quizzes taken part in", () => {
    const ranked = rankGameNight([
      quiz(["ann"], [answer("ann", 0, 0), answer("ann", 1, 0)]),
      // cleo joined for the second quiz only.
      quiz(["ann", "cleo"], [answer("cleo", 0, 0)]),
    ]);
    const cleo = ranked.find((r) => r.playerId === "cleo");
    const ann = ranked.find((r) => r.playerId === "ann");
    expect(cleo).toMatchObject({
      correctCount: 1,
      questionCount: 2,
      quizzesPlayed: 1,
      quizPlaces: [null, 1],
    });
    expect(ann).toMatchObject({
      correctCount: 2,
      questionCount: 4,
      quizzesPlayed: 2,
      quizPlaces: [1, 2],
    });
  });

  it("leaves voided questions out of the question count", () => {
    const ranked = rankGameNight([
      quiz(["ann"], [answer("ann", 0, 0), answer("ann", 1, 0)], [1]),
    ]);
    expect(ranked[0]).toMatchObject({ correctCount: 1, questionCount: 1 });
  });

  it("lets players with the same points share the place", () => {
    const ranked = rankGameNight([
      quiz(["ann", "bob"], [answer("ann", 0, 0)]),
      quiz(["ann", "bob"], [answer("bob", 0, 0)]),
    ]);
    expect(ranked.map((r) => [r.playerId, r.place, r.points])).toEqual([
      ["ann", 1, 18],
      ["bob", 1, 18],
    ]);
  });

  it("is empty before the first quiz", () => {
    expect(rankGameNight([])).toEqual([]);
  });
});
