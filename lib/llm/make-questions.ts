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
import type { QuestionPlan } from "./difficulty";
import type { Language } from "./types";
import { VERIFY_SCHEMA, judgeVerification, verifyMessages } from "./verify";

// The question pipeline (see "Questions" in docs/SPEC.md).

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

/** The most tokens the topic check may answer with (its answer is short). */
const TOPIC_MAX_TOKENS = 1000;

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
    maxTokens: TOPIC_MAX_TOKENS,
  });
  addUsage(stats, usage);
  stats.ms = Date.now() - started;

  const check = parseTopicCheck(data);
  if (!check) throw new LlmError("invalid_answer", "Unusable topic check");
  return { check, stats };
}

/** Questions asked for in one call. Keeps each call within the rate limit. */
const BATCH_SIZE = 10;
/**
 * The most tokens one call may answer with, reasoning included. Rate limits
 * like Groq's (about 8,000 tokens per minute on the free tier) can count
 * this whole amount while the call runs, so it is kept low. In our first
 * tests a batch of 10 used about 700 tokens to write and 1,300 to verify.
 */
const BATCH_MAX_TOKENS = 3000;
/** The fewest questions a quiz can have (the database requires 5–30). */
export const MIN_QUESTIONS = 5;

export type MadeSet = {
  questions: MadeQuestion[];
  /** The generator's calls, and how many questions each step kept. */
  stats: CallStats & {
    asked: number;
    generated: number;
    passedFormat: number;
    verified: number;
    /** Why questions were dropped, by the format check and the verifier. */
    dropped: Record<string, number>;
    /** The verifier's calls, or "off" if the host turned it off. */
    verifier: CallStats | "off";
  };
};

/**
 * Steps 2–5: generates twice as many questions as needed, keeps those that
 * pass the format check, shuffles their options, and keeps those the
 * verifier confirms. If fewer than planned are left, the quiz gets fewer
 * questions (at least MIN_QUESTIONS).
 *
 * The plan says how many questions of each difficulty, in playing order
 * (Rising: easy, then medium, then hard).
 *
 * The options are shuffled before the verifier sees them, so their order
 * gives nothing away (the generator writes the correct answer first).
 */
export async function makeQuestions(input: {
  title: string;
  areas: readonly string[];
  language: Language;
  plan: QuestionPlan;
  /**
   * Whether the verifier checks the questions. A testing setting on the
   * host's phone, to compare quizzes with and without it.
   */
  verify: boolean;
}): Promise<MadeSet> {
  const stats: MadeSet["stats"] = {
    ...emptyStats(),
    asked: 0,
    generated: 0,
    passedFormat: 0,
    verified: 0,
    dropped: {},
    verifier: input.verify ? emptyStats() : "off",
  };
  const verifierStats = stats.verifier;
  const drop = (reasons: readonly string[]) => {
    for (const reason of reasons) {
      stats.dropped[reason] = (stats.dropped[reason] ?? 0) + 1;
    }
  };
  const started = Date.now();
  const total = input.plan.reduce((sum, level) => sum + level.count, 0);
  // Every question made so far, so new ones are different.
  const drafts: DraftQuestion[] = [];
  const verified: MadeQuestion[] = [];
  const verifying: Promise<void>[] = [];
  let verifierError: unknown = null;

  // The verifier uses another model, with its own rate limit, so it checks
  // each batch while the generator writes the next one.
  function verify(batch: MadeQuestion[]): Promise<void> {
    const verifyStarted = Date.now();
    return chatJson({
      role: "verifier",
      messages: verifyMessages(batch),
      schemaName: "verification",
      schema: VERIFY_SCHEMA,
      maxTokens: BATCH_MAX_TOKENS,
    }).then(
      ({ data, usage }) => {
        if (verifierStats !== "off") {
          addUsage(verifierStats, usage);
          verifierStats.ms += Date.now() - verifyStarted;
        }
        const result = judgeVerification(batch, data);
        verified.push(...result.passed);
        drop(result.dropped);
      },
      (error: unknown) => {
        // Unchecked questions are not played.
        console.error("Verification failed", error);
        verifierError = error;
        drop(batch.map(() => "verifier failed"));
      },
    );
  }

  try {
    for (const level of input.plan) {
      if (level.count === 0) continue;
      const target = level.count * 2;
      // One more batch than needed, for questions that fail the format check.
      const maxBatches = Math.ceil(target / BATCH_SIZE) + 1;
      let made = 0;

      for (let batch = 0; batch < maxBatches && made < target; batch++) {
        const ask = Math.min(BATCH_SIZE, target - made);
        let data: unknown;
        try {
          const answer = await chatJson({
            role: "generator",
            messages: generationMessages({
              title: input.title,
              areas: input.areas,
              language: input.language,
              difficulty: level.difficulty,
              count: ask,
              avoid: drafts.map((question) => question.text),
            }),
            schemaName: "quiz_questions",
            schema: QUESTIONS_SCHEMA,
            maxTokens: BATCH_MAX_TOKENS,
          });
          addUsage(stats, answer.usage);
          data = answer.data;
        } catch (error) {
          // With enough questions of this level already, play with those.
          if (made >= level.count) break;
          throw error;
        }
        stats.asked += ask;

        const checked = checkFormat(
          data,
          level.difficulty,
          drafts.map((question) => question.text),
        );
        stats.generated += checked.passed.length + checked.dropped.length;
        drop(checked.dropped);
        drafts.push(...checked.passed);
        made += checked.passed.length;
        const batchMade = checked.passed.map((draft) => shuffleOptions(draft));
        if (verifierStats === "off") verified.push(...batchMade);
        else if (batchMade.length > 0) verifying.push(verify(batchMade));
      }
    }
  } finally {
    await Promise.all(verifying);
  }
  stats.passedFormat = drafts.length;
  stats.verified = verified.length;
  stats.ms = Date.now() - started;

  // Each level: a random selection in random order, so the areas are
  // mixed. The levels stay in the plan's order.
  const questions = input.plan.flatMap((level) =>
    shuffled(
      verified.filter((question) => question.difficulty === level.difficulty),
    ).slice(0, level.count),
  );

  if (questions.length < Math.min(MIN_QUESTIONS, total)) {
    // If the verifier itself failed, say why (for example its rate limit).
    if (verifierError instanceof LlmError) throw verifierError;
    if (verifierError) {
      throw new LlmError("verifier_failed", String(verifierError), stats);
    }
    throw new LlmError(
      "too_few_questions",
      `Only ${questions.length} questions passed the checks`,
      stats,
    );
  }
  return { questions, stats };
}

function shuffled<T>(list: readonly T[]): T[] {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
