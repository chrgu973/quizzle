// Types shared by the LLM code. Pure: no network, React or Supabase.

/** The question language setting (see "Settings" in docs/SPEC.md). */
export type Language = "en" | "sv";

export const LANGUAGE_NAMES: Record<Language, string> = {
  en: "English",
  sv: "Swedish",
};

/** The difficulty setting of a quiz. Rising mixes easy, medium and hard. */
export type Difficulty = "easy" | "medium" | "hard" | "rising" | "extreme";

/** The difficulty of a single question. */
export type QuestionDifficulty = "easy" | "medium" | "hard" | "extreme";

export type ChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

/** A JSON schema for the LLM's answer (OpenAI-style structured output). */
export type JsonSchema = Record<string, unknown>;
