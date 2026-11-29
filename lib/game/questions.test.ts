/// <reference types="vitest/globals" />
import { QUESTIONS, getQuestion } from "./questions";

describe("QUESTIONS", () => {
  it("has between 5 and 30 questions, as the database requires", () => {
    expect(QUESTIONS.length).toBeGreaterThanOrEqual(5);
    expect(QUESTIONS.length).toBeLessThanOrEqual(30);
  });

  it("has four different options and a valid correct option per question", () => {
    for (const question of QUESTIONS) {
      expect(new Set(question.options).size).toBe(4);
      expect(question.correct).toBeGreaterThanOrEqual(0);
      expect(question.correct).toBeLessThanOrEqual(3);
    }
  });
});

describe("getQuestion", () => {
  it("returns null past the end of the list", () => {
    expect(getQuestion(0)).toBe(QUESTIONS[0]);
    expect(getQuestion(QUESTIONS.length)).toBeNull();
  });
});
