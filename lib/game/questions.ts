// Step 2 has one hard-coded question. Later steps replace it with questions
// written by an LLM.

export type Question = {
  text: string;
  /** Always four options. */
  options: readonly [string, string, string, string];
  /** Index (0–3) of the correct option. */
  correct: number;
};

export const HARDCODED_QUESTION: Question = {
  text: "Which planet is closest to the Sun?",
  options: ["Venus", "Mercury", "Mars", "Earth"],
  correct: 1,
};

/** Labels shown next to the options, on the shared screen and on phones. */
export const OPTION_LABELS = ["A", "B", "C", "D"] as const;
