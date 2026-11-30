"use client";

import { useState, type FormEvent } from "react";
import type { ScoringMode } from "@/lib/game/scoring";
import { ANSWER_SECONDS } from "@/lib/game/timing";
import { TOPIC_MAX_LENGTH, isValidTopic } from "@/lib/llm/topic";
import type { Language } from "@/lib/llm/types";
import { startQuiz } from "@/lib/supabase/game";
import type { QuestionsResponse } from "@/app/api/questions/route";
import type { TopicResponse } from "@/app/api/topic/route";

/** Questions per quiz until the settings come (step 5). */
const QUESTION_COUNT = 10;

const SCORING_OPTIONS: { mode: ScoringMode; label: string; hint: string }[] = [
  {
    mode: "most_correct",
    label: "Most correct",
    hint: "Most correct answers wins",
  },
  { mode: "speed", label: "Speed", hint: "Fast correct answers score more" },
];

const QUESTIONS_ERROR_TEXT: Record<
  Exclude<QuestionsResponse, { ok: true }>["error"],
  string
> = {
  invalid_request: "Something went wrong. Change the topic and try again.",
  not_host: "Only the host can make questions.",
  too_few_questions:
    "Too few good questions came out for this topic. Try again or pick a broader topic.",
  busy: "The question service is busy. Wait a minute and try again.",
  llm_failed: "The questions could not be made. Try again.",
};

/** The question language: the host phone's language (see "Settings"). */
function phoneLanguage(): Language {
  return navigator.language.toLowerCase().startsWith("sv") ? "sv" : "en";
}

async function post<T>(url: string, body: unknown): Promise<T | null> {
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return (await response.json()) as T;
  } catch (error) {
    console.error(`${url} failed`, error);
    return null;
  }
}

type Topic = { setId: string; title: string; areas: string[] };

type Step =
  | { step: "topic"; error?: string }
  | { step: "checking" }
  | ({ step: "generating" } & Topic)
  | ({ step: "ready"; questionCount: number } & Topic)
  | ({ step: "failed"; error: string } & Topic);

// The host's controls between quizzes: a topic, the questions for it, the
// scoring mode, and Start. The host sees the topic areas, never the
// questions (see "Game flow" in docs/SPEC.md).
export function QuizSetup({
  playerToken,
  scoringMode,
  onScoringModeChange,
  topic,
  onTopicChange,
  startLabel,
}: {
  playerToken: string;
  scoringMode: ScoringMode;
  onScoringModeChange: (mode: ScoringMode) => void;
  /** Kept by the parent, so the next quiz can reuse it. */
  topic: string;
  onTopicChange: (topic: string) => void;
  startLabel: string;
}) {
  const [state, setState] = useState<Step>({ step: "topic" });
  const [starting, setStarting] = useState(false);
  const [startFailed, setStartFailed] = useState(false);

  async function makeQuestions(found: Topic) {
    setState({ step: "generating", ...found });
    const result = await post<QuestionsResponse>("/api/questions", {
      playerToken,
      setId: found.setId,
      count: QUESTION_COUNT,
    });
    if (result?.ok) {
      setState({
        step: "ready",
        ...found,
        setId: result.setId,
        questionCount: result.questionCount,
      });
    } else {
      setState({
        step: "failed",
        ...found,
        error: result
          ? QUESTIONS_ERROR_TEXT[result.error]
          : QUESTIONS_ERROR_TEXT.llm_failed,
      });
    }
  }

  async function checkTopic(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isValidTopic(topic)) {
      setState({ step: "topic", error: "Type a topic." });
      return;
    }
    setState({ step: "checking" });
    const result = await post<TopicResponse>("/api/topic", {
      playerToken,
      topic,
      language: phoneLanguage(),
    });
    if (result?.ok) {
      await makeQuestions(result);
    } else if (result?.error === "rejected") {
      setState({ step: "topic", error: result.reason });
    } else {
      setState({
        step: "topic",
        error: "The topic could not be checked. Try again.",
      });
    }
  }

  async function start(questionSetId: string) {
    setStarting(true);
    setStartFailed(false);
    try {
      await startQuiz(playerToken, {
        scoringMode,
        answerSeconds: ANSWER_SECONDS,
        questionSetId,
      });
    } catch (error) {
      console.error("Could not start the quiz", error);
      setStartFailed(true);
    }
    setStarting(false);
  }

  if (state.step === "topic" || state.step === "checking") {
    const checking = state.step === "checking";
    return (
      <form
        onSubmit={checkTopic}
        className="flex w-full max-w-sm flex-col gap-3"
      >
        <label className="flex flex-col gap-2 text-left">
          <span className="font-semibold">Quiz topic</span>
          <input
            value={topic}
            onChange={(event) => onTopicChange(event.target.value)}
            maxLength={TOPIC_MAX_LENGTH}
            placeholder="For example: Space, 80s music, Roman history"
            enterKeyHint="go"
            disabled={checking}
            className="rounded-xl border border-foreground/20 bg-transparent px-4 py-3 text-xl"
          />
        </label>
        {state.step === "topic" && state.error && (
          <p role="alert" className="rounded-xl bg-red-500/15 p-3">
            {state.error}
          </p>
        )}
        <button
          type="submit"
          disabled={checking}
          className="rounded-xl bg-violet-600 py-4 text-xl font-bold text-white disabled:opacity-50"
        >
          {checking ? "Checking the topic…" : "Make questions"}
        </button>
      </form>
    );
  }

  const changeTopic = (
    <button
      type="button"
      onClick={() => setState({ step: "topic" })}
      className="underline opacity-70"
    >
      Change topic
    </button>
  );

  return (
    <div className="flex w-full max-w-sm flex-col gap-4">
      <section className="flex flex-col gap-2 rounded-xl bg-foreground/5 p-4">
        <p className="text-2xl font-bold">{state.title}</p>
        <ul className="flex flex-wrap justify-center gap-2">
          {state.areas.map((area) => (
            <li
              key={area}
              className="rounded-full bg-violet-600/15 px-3 py-1 text-sm"
            >
              {area}
            </li>
          ))}
        </ul>
      </section>

      {state.step === "generating" && (
        <p aria-live="polite" className="text-lg">
          Writing questions… This can take up to a minute.
        </p>
      )}

      {state.step === "failed" && (
        <>
          <p role="alert" className="rounded-xl bg-red-500/15 p-3">
            {state.error}
          </p>
          <button
            type="button"
            onClick={() => makeQuestions(state)}
            className="rounded-xl bg-violet-600 py-4 text-xl font-bold text-white"
          >
            Try again
          </button>
          {changeTopic}
        </>
      )}

      {state.step === "ready" && (
        <>
          <p className="text-lg">
            {state.questionCount} questions ready, {ANSWER_SECONDS} seconds
            each.
            {state.questionCount < QUESTION_COUNT &&
              " Fewer than asked for: not enough good questions came out."}
          </p>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 font-semibold">Scoring</legend>
            <div className="grid grid-cols-2 gap-2">
              {SCORING_OPTIONS.map((option) => (
                <button
                  key={option.mode}
                  type="button"
                  aria-pressed={scoringMode === option.mode}
                  onClick={() => onScoringModeChange(option.mode)}
                  className={`flex flex-col gap-1 rounded-xl p-3 text-left ${
                    scoringMode === option.mode
                      ? "bg-violet-600 text-white"
                      : "bg-foreground/5"
                  }`}
                >
                  <span className="font-bold">{option.label}</span>
                  <span className="text-sm opacity-80">{option.hint}</span>
                </button>
              ))}
            </div>
          </fieldset>
          {startFailed && (
            <p role="alert" className="rounded-xl bg-red-500/15 p-3">
              Could not start the quiz. Try again.
            </p>
          )}
          <button
            type="button"
            onClick={() => start(state.setId)}
            disabled={starting}
            className="rounded-xl bg-violet-600 py-4 text-xl font-bold text-white disabled:opacity-50"
          >
            {starting ? "Starting…" : startLabel}
          </button>
          <button
            type="button"
            onClick={() => makeQuestions(state)}
            disabled={starting}
            className="underline opacity-70"
          >
            New questions, same topic
          </button>
          {changeTopic}
        </>
      )}
    </div>
  );
}
