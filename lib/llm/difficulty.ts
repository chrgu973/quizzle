// The difficulty setting (see "Difficulty" in docs/SPEC.md). Pure code.

import type { Difficulty, QuestionDifficulty } from "./types";

export const DIFFICULTIES: {
  value: Difficulty;
  label: string;
  hint: string;
}[] = [
  { value: "easy", label: "Easy", hint: "Kids can play" },
  { value: "medium", label: "Medium", hint: "For casual fans" },
  { value: "hard", label: "Hard", hint: "For enthusiasts" },
  { value: "rising", label: "Rising", hint: "Easy, then medium, then hard" },
  { value: "extreme", label: "Extreme", hint: "For experts only" },
];

export const DEFAULT_DIFFICULTY: Difficulty = "medium";

export function isDifficulty(value: unknown): value is Difficulty {
  return DIFFICULTIES.some((difficulty) => difficulty.value === value);
}

/** How many questions of each difficulty a quiz gets, in playing order. */
export type QuestionPlan = { difficulty: QuestionDifficulty; count: number }[];

/**
 * Rising: one third each of Easy, Medium and Hard, in that order. A
 * remainder goes to Medium first, then Easy (10 → 3/4/3).
 */
export function risingSplit(count: number): QuestionPlan {
  const third = Math.floor(count / 3);
  const remainder = count % 3;
  return [
    { difficulty: "easy", count: third + (remainder >= 2 ? 1 : 0) },
    { difficulty: "medium", count: third + (remainder >= 1 ? 1 : 0) },
    { difficulty: "hard", count: third },
  ];
}

export function questionPlan(
  difficulty: Difficulty,
  count: number,
): QuestionPlan {
  return difficulty === "rising" ? risingSplit(count) : [{ difficulty, count }];
}
