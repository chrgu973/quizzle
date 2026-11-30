/// <reference types="vitest/globals" />
import type { MadeQuestion } from "./questions";
import { judgeVerification, modelFamily, verifyMessages } from "./verify";

const question = (correct: number, text = `Question ${correct}`) =>
  ({
    text,
    options: ["Paris", "Rome", "Oslo", "Bern"],
    correct,
    area: "Capitals",
    difficulty: "medium",
  }) satisfies MadeQuestion;

describe("verifyMessages", () => {
  it("shows the options in play order without the correct answer", () => {
    const [, user] = verifyMessages([question(2)]);
    expect(JSON.parse(user.content)).toEqual({
      questions: [
        {
          id: 0,
          question: "Question 2",
          options: { A: "Paris", B: "Rome", C: "Oslo", D: "Bern" },
        },
      ],
    });
    expect(user.content).not.toContain("correct");
  });

  it("keeps 1 for absurd options, so clearly wrong easy options pass", () => {
    const [system] = verifyMessages([question(0)]);
    expect(system.content).toContain("1 = absurd");
    expect(system.content).toContain("rate those 2, not 1");
  });
});

describe("judgeVerification", () => {
  it("keeps a question the verifier answered right with good options", () => {
    const q = question(1);
    expect(
      judgeVerification([q], {
        questions: [{ id: 0, answer: "B", ratings: [3, 5, 2, 4] }],
      }),
    ).toEqual({ passed: [q], dropped: [] });
  });

  it("drops a question the verifier answered differently", () => {
    expect(
      judgeVerification([question(1)], {
        questions: [{ id: 0, answer: "A", ratings: [5, 5, 3, 3] }],
      }),
    ).toEqual({ passed: [], dropped: ["verifier disagreed"] });
  });

  it("drops a question with a wrong option rated below 2", () => {
    expect(
      judgeVerification([question(1)], {
        questions: [{ id: 0, answer: "B", ratings: [3, 5, 1, 4] }],
      }).dropped,
    ).toEqual(["weak wrong option"]);
  });

  it("ignores the rating of the correct option", () => {
    expect(
      judgeVerification([question(1)], {
        questions: [{ id: 0, answer: "B", ratings: [3, 1, 3, 3] }],
      }).passed,
    ).toHaveLength(1);
  });

  it("drops questions without a usable verdict", () => {
    const list = [question(0, "a"), question(0, "b"), question(0, "c")];
    expect(
      judgeVerification(list, {
        questions: [
          { id: 0, answer: "A", ratings: [3, 3, 3] },
          { id: 2, answer: "A", ratings: [3, 3, 3, 2.5] },
        ],
      }).dropped,
    ).toEqual(["not verified", "not verified", "not verified"]);
    expect(judgeVerification(list, null).dropped).toHaveLength(3);
  });

  it("matches verdicts by id, whatever their order", () => {
    const list = [question(0, "a"), question(3, "b")];
    const result = judgeVerification(list, {
      questions: [
        { id: 1, answer: "D", ratings: [2, 2, 2, 5] },
        { id: 0, answer: "B", ratings: [3, 3, 3, 3] },
      ],
    });
    expect(result.passed.map((q) => q.text)).toEqual(["b"]);
    expect(result.dropped).toEqual(["verifier disagreed"]);
  });
});

describe("modelFamily", () => {
  it("reads the maker or the first word of a model id", () => {
    expect(modelFamily("openai/gpt-oss-120b")).toBe("openai");
    expect(modelFamily("qwen/qwen3.8-27b")).toBe("qwen");
    expect(modelFamily("llama-3.3-70b-versatile")).toBe("llama");
    expect(modelFamily("Claude-Sonnet-5-5")).toBe("claude");
  });
});
