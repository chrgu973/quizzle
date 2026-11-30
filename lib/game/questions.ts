// A question of a multiplayer quiz. The questions are written by an LLM
// before the game (see lib/llm) and loaded from the database one at a time.

export type Question = {
  text: string;
  /** Always four options. */
  options: readonly [string, string, string, string];
  /** Index (0–3) of the correct option. Null until the reveal. */
  correct: number | null;
};

/** Labels shown next to the options, on the shared screen and on phones. */
export const OPTION_LABELS = ["A", "B", "C", "D"] as const;
