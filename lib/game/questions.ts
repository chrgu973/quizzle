import { SAMPLE_QUESTIONS } from "./solo";

// The questions of a multiplayer quiz. Until step 4 (LLM questions) these are
// the same hard-coded sample questions as single-player mode.

export type Question = {
  text: string;
  /** Always four options. */
  options: readonly [string, string, string, string];
  /** Index (0–3) of the correct option. */
  correct: number;
};

// Not shuffled: the shared screen and every phone must show the options in
// the same order, and each of them loads this list on its own.
export const QUESTIONS: readonly Question[] = SAMPLE_QUESTIONS.map(
  (question) => ({
    text: question.prompt,
    options: question.options,
    correct: question.correctIndex,
  }),
);

/** The question with this number (counting from 0), or null if there is none. */
export function getQuestion(questionNumber: number): Question | null {
  return QUESTIONS[questionNumber] ?? null;
}

/** Labels shown next to the options, on the shared screen and on phones. */
export const OPTION_LABELS = ["A", "B", "C", "D"] as const;
