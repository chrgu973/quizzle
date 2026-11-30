import "server-only";

// Which provider and model does each job. Every provider is called through
// its OpenAI-compatible API, so adding one (for example OpenRouter as a
// fallback, or Claude as the verifier) means adding it here.
//
// The models can be changed without code changes with the env variables
// LLM_TOPIC_MODEL and LLM_GENERATOR_MODEL.

export type LlmRole = "topic" | "generator";

type Provider = {
  name: string;
  baseUrl: string;
  /** The env variable with the API key. */
  keyVariable: string;
};

const GROQ: Provider = {
  name: "groq",
  baseUrl: "https://api.groq.com/openai/v1",
  keyVariable: "GROQ_API_KEY",
};

export type LlmConfig = {
  provider: Provider;
  model: string;
  /** Extra request fields this model understands. */
  extra: Record<string, unknown>;
};

export function llmConfig(role: LlmRole): LlmConfig {
  switch (role) {
    case "topic":
      // A small, fast model: the topic check is a short, simple task.
      return {
        provider: GROQ,
        model: process.env.LLM_TOPIC_MODEL || "openai/gpt-oss-20b",
        extra: { reasoning_effort: "low" },
      };
    case "generator":
      return {
        provider: GROQ,
        model: process.env.LLM_GENERATOR_MODEL || "openai/gpt-oss-120b",
        extra: { reasoning_effort: "low" },
      };
  }
}

/** List prices in US dollars per million tokens, for the events log. */
const PRICES: Record<string, { input: number; output: number }> = {
  "openai/gpt-oss-20b": { input: 0.075, output: 0.3 },
  "openai/gpt-oss-120b": { input: 0.15, output: 0.6 },
};

/** The list price of a call, or null for a model without a known price. */
export function costUsd(
  model: string,
  inputTokens: number,
  outputTokens: number,
): number | null {
  const price = PRICES[model];
  if (!price) return null;
  return (inputTokens * price.input + outputTokens * price.output) / 1_000_000;
}
