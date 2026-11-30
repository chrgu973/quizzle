import "server-only";

import { modelFamily } from "./verify";

// Which provider and model does each job. Every provider is called through
// its OpenAI-compatible API, so adding one (for example OpenRouter as a
// fallback, or Claude as the verifier) means adding it here.
//
// The models can be changed without code changes with the env variables
// LLM_TOPIC_MODEL, LLM_GENERATOR_MODEL and LLM_VERIFIER_MODEL.

export type LlmRole = "topic" | "generator" | "verifier";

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
    case "verifier": {
      // The spec asks for a model from a different family than the
      // generator, so it doesn't share the generator's blind spots.
      const model = process.env.LLM_VERIFIER_MODEL || "qwen/qwen3.8-27b";
      if (modelFamily(model) === modelFamily(llmConfig("generator").model)) {
        throw new Error(
          `The verifier (${model}) must be from a different model family than the generator`,
        );
      }
      return {
        provider: GROQ,
        model,
        // Qwen puts its reasoning in the answer unless told otherwise.
        extra: { reasoning_effort: "low", reasoning_format: "parsed" },
      };
    }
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
