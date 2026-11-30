import "server-only";

import { chatJson, LlmError, type LlmUsage } from "./client";
import { costUsd } from "./config";
import {
  QUESTIONS_SCHEMA,
  checkFormat,
  generationMessages,
  shuffleOptions,
  type DraftQuestion,
  type MadeQuestion,
} from "./questions";
import {
  TOPIC_CHECK_SCHEMA,
  parseTopicCheck,
  topicCheckMessages,
  type TopicCheck,
} from "./topic";
import type { Language, QuestionDifficulty } from "./types";

// The question pipeline (see "Questions" in docs/SPEC.md). Steps 1, 2, 3
// and 5; the verifier (step 4) comes in a later pull request.

/** Tokens and cost of one or more LLM calls, for the events log. */
export type CallStats = {
  ms: number;
  calls: number;
  models: string[];
  inputTokens: number;
  outputTokens: number;
  costUsd: number | null;
};

function emptyStats(): CallStats {
  return {
    ms: 0,
    calls: 0,
    models: [],
    inputTokens: 0,
    outputTokens: 0,
    costUsd: 0,
  };
}

function addUsage(stats: CallStats, usage: LlmUsage): void {
  stats.calls += 1;
  if (!stats.models.includes(usage.model)) stats.models.push(usage.model);
  stats.inputTokens += usage.inputTokens;
  stats.outputTokens += usage.outputTokens;
  const cost = costUsd(usage.model, usage.inputTokens, usage.outputTokens);
  stats.costUsd =
    cost === null || stats.costUsd === null ? null : stats.costUsd + cost;
}

/** Step 1: the topic check. */
export async function checkTopic(
  topic: string,
  language: Language,
): Promise<{ check: TopicCheck; stats: CallStats }> {
  const stats = emptyStats();
  const started = Date.now();
  const { data, usage } = await chatJson({
    role: "topic",
    messages: topicCheckMessages(topic, language),
    schemaName: "topic_check",
    schema: TOPIC_CHECK_SCHEMA,
    maxTokens: 2000,
  });
  addUsage(stats, usage);
  stats.ms = Date.now() - started;

  const check = parseTopicCheck(data);
  if (!check) throw new LlmError("invalid_answer", "Unusable topic check");
  return { check, stats };
}

/** Questions asked for in one call. Keeps each call within the rate limit. */
const BATCH_SIZE = 10;
/** The fewest questions a quiz can have (the database requires 5–30). */
export const MIN_QUESTIONS = 5;

export type MadeSet = {
  questions: MadeQuestion[];
  stats: CallStats & {
    asked: number;
    generated: number;
    passedFormat: number;
    dropped: Record<string, number>;
  };
};

/**
 * Steps 2, 3 and 5: generates twice as many questions as needed, keeps
 * those that pass the format check, and shuffles their options. If fewer
 * than `count` pass, the quiz gets fewer questions (at least MIN_QUESTIONS).
 */
export async function makeQuestions(input: {
  title: string;
  areas: readonly string[];
  language: Language;
  difficulty: QuestionDifficulty;
  count: number;
}): Promise<MadeSet> {
  const stats: MadeSet["stats"] = {
    ...emptyStats(),
    asked: 0,
    generated: 0,
    passedFormat: 0,
    dropped: {},
  };
  const started = Date.now();
  const target = input.count * 2;
  // One more batch than needed, for questions that fail the format check.
  const maxBatches = Math.ceil(target / BATCH_SIZE) + 1;
  const passed: DraftQuestion[] = [];

  for (let batch = 0; batch < maxBatches && passed.length < target; batch++) {
    const ask = Math.min(BATCH_SIZE, target - passed.length);
    let data: unknown;
    try {
      const answer = await chatJson({
        role: "generator",
        messages: generationMessages({
          ...input,
          count: ask,
          avoid: passed.map((question) => question.text),
        }),
        schemaName: "quiz_questions",
        schema: QUESTIONS_SCHEMA,
        maxTokens: 6000,
      });
      addUsage(stats, answer.usage);
      data = answer.data;
    } catch (error) {
      // With enough questions already, play with those.
      if (passed.length >= input.count) break;
      throw error;
    }
    stats.asked += ask;

    const checked = checkFormat(
      data,
      input.difficulty,
      passed.map((question) => question.text),
    );
    stats.generated += checked.passed.length + checked.dropped.length;
    for (const reason of checked.dropped) {
      stats.dropped[reason] = (stats.dropped[reason] ?? 0) + 1;
    }
    passed.push(...checked.passed);
  }
  stats.passedFormat = passed.length;
  stats.ms = Date.now() - started;

  if (passed.length < MIN_QUESTIONS) {
    throw new LlmError(
      "too_few_questions",
      `Only ${passed.length} questions passed the checks`,
    );
  }

  // A random selection in random order, so the areas are mixed.
  const chosen = shuffled(passed).slice(0, input.count);
  return { questions: chosen.map((draft) => shuffleOptions(draft)), stats };
}

function shuffled<T>(list: readonly T[]): T[] {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
