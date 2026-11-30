import "server-only";

import { llmConfig, type LlmRole } from "./config";
import type { ChatMessage, JsonSchema } from "./types";

// Calls an LLM through an OpenAI-compatible chat completions API and returns
// its JSON answer. Server only: it uses the API keys.

export class LlmError extends Error {
  constructor(
    /** For the events log, for example "rate_limited" or "http_500". */
    readonly code: string,
    message: string,
    /** Extra details for the events log, for example why questions were dropped. */
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export type LlmUsage = {
  model: string;
  inputTokens: number;
  outputTokens: number;
};

/** Longest wait for one LLM answer. */
const REQUEST_TIMEOUT_MS = 90_000;
/** Longest total wait when the provider says "too many requests" (429). */
const MAX_RATE_LIMIT_WAIT_MS = 65_000;

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

export async function chatJson(input: {
  role: LlmRole;
  messages: ChatMessage[];
  /** A name for the answer format, for example "topic_check". */
  schemaName: string;
  schema: JsonSchema;
  maxTokens: number;
}): Promise<{ data: unknown; usage: LlmUsage }> {
  const { provider, model, extra } = llmConfig(input.role);
  const apiKey = process.env[provider.keyVariable];
  if (!apiKey) {
    throw new LlmError("no_api_key", `${provider.keyVariable} is not set`);
  }

  const body = JSON.stringify({
    model,
    messages: input.messages,
    response_format: {
      type: "json_schema",
      json_schema: {
        name: input.schemaName,
        strict: true,
        schema: input.schema,
      },
    },
    max_completion_tokens: input.maxTokens,
    ...extra,
  });

  let waitedMs = 0;
  let retriedError = false;
  for (;;) {
    let response: Response;
    try {
      response = await fetch(`${provider.baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      if (!retriedError) {
        retriedError = true;
        continue;
      }
      throw new LlmError(
        "network",
        `Could not reach ${provider.name}: ${error}`,
      );
    }

    if (response.status === 429) {
      // The free tier allows a few thousand tokens per minute. Wait as long
      // as the provider asks, within a limit.
      const retryAfter = Number(response.headers.get("retry-after"));
      const waitMs = Math.ceil(
        (Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : 5) * 1000,
      );
      if (waitedMs + waitMs > MAX_RATE_LIMIT_WAIT_MS) {
        throw new LlmError("rate_limited", `${provider.name} rate limit`);
      }
      await sleep(waitMs);
      waitedMs += waitMs;
      continue;
    }

    // Server errors, and an answer that didn't match the schema (Groq
    // returns 400 for that), get one more try.
    if (!response.ok) {
      const text = await response.text();
      const retryable =
        response.status >= 500 || text.includes("json_validate_failed");
      if (retryable && !retriedError) {
        retriedError = true;
        await sleep(1000);
        continue;
      }
      throw new LlmError(
        `http_${response.status}`,
        `${provider.name} answered ${response.status}: ${text.slice(0, 300)}`,
      );
    }

    const result = (await response.json()) as {
      choices?: { message?: { content?: string | null } }[];
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const content = result.choices?.[0]?.message?.content ?? "";
    const usage: LlmUsage = {
      model,
      inputTokens: result.usage?.prompt_tokens ?? 0,
      outputTokens: result.usage?.completion_tokens ?? 0,
    };
    try {
      return { data: JSON.parse(content) as unknown, usage };
    } catch {
      throw new LlmError("invalid_json", "The answer was not valid JSON");
    }
  }
}
