/// <reference types="vitest/globals" />
import { isDifficulty, questionPlan, risingSplit } from "./difficulty";

const counts = (count: number) =>
  risingSplit(count).map((level) => level.count);

describe("risingSplit", () => {
  it("splits 10 as 3/4/3, as in the spec", () => {
    expect(risingSplit(10)).toEqual([
      { difficulty: "easy", count: 3 },
      { difficulty: "medium", count: 4 },
      { difficulty: "hard", count: 3 },
    ]);
  });

  it("gives a remainder to Medium first, then Easy", () => {
    expect(counts(9)).toEqual([3, 3, 3]);
    expect(counts(11)).toEqual([4, 4, 3]);
    expect(counts(5)).toEqual([2, 2, 1]);
    expect(counts(30)).toEqual([10, 10, 10]);
  });

  it("always adds up to the number of questions", () => {
    for (let count = 5; count <= 30; count++) {
      expect(counts(count).reduce((a, b) => a + b)).toBe(count);
    }
  });
});

describe("questionPlan", () => {
  it("uses one level for every setting except Rising", () => {
    expect(questionPlan("extreme", 12)).toEqual([
      { difficulty: "extreme", count: 12 },
    ]);
    expect(questionPlan("rising", 6)).toEqual(risingSplit(6));
  });
});

describe("isDifficulty", () => {
  it("accepts the five settings only", () => {
    expect(isDifficulty("rising")).toBe(true);
    expect(isDifficulty("impossible")).toBe(false);
    expect(isDifficulty(undefined)).toBe(false);
  });
});
