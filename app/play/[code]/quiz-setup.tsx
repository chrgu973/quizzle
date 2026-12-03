"use client";

import { useState, type FormEvent } from "react";
import type { ScoringMode } from "@/lib/game/scoring";
import {
  ANSWER_TIME_OPTIONS,
  DEFAULT_ANSWER_TIME,
  DEFAULT_SCORING_MODE,
  type AnswerTimeSeconds,
} from "@/lib/game/solo";
import { DEFAULT_DIFFICULTY, DIFFICULTIES } from "@/lib/llm/difficulty";
import { TOPIC_MAX_LENGTH, isValidTopic } from "@/lib/llm/topic";
import {
  LANGUAGE_NAMES,
  type Difficulty,
  type Language,
} from "@/lib/llm/types";
import { startQuiz } from "@/lib/supabase/game";
import type { QuestionsResponse } from "@/app/api/questions/route";
import type { TopicResponse } from "@/app/api/topic/route";

// The settings the host chooses (see "Settings" in docs/SPEC.md). The first
// three shape the questions, so they are chosen with the topic; answer
// time, scoring and question text on phones only change how the quiz is
// played, so they are chosen at Start.
export type QuizSettings = {
  difficulty: Difficulty;
  questionCount: number;
  language: Language;
  answerSeconds: AnswerTimeSeconds;
  scoringMode: ScoringMode;
  /** Whether phones show the question text above the options. */
  questionTextOnPhones: boolean;
  /**
   * Whether a second LLM checks the questions (the verifier). Not in the
   * spec: a testing setting, to compare quizzes with and without it.
   */
  verifyQuestions: boolean;
};

export const QUESTION_COUNT_MIN = 5;
export const QUESTION_COUNT_MAX = 30;

/** The defaults from the spec. The language is the host phone's language. */
export function defaultQuizSettings(): QuizSettings {
  return {
    difficulty: DEFAULT_DIFFICULTY,
    questionCount: 10,
    language: navigator.language.toLowerCase().startsWith("sv") ? "sv" : "en",
    answerSeconds: DEFAULT_ANSWER_TIME,
    scoringMode: DEFAULT_SCORING_MODE,
    questionTextOnPhones: false,
    verifyQuestions: true,
  };
}

const QUESTION_TEXT_OPTIONS = [
  { value: "off", label: "Off", hint: "Read it on the big screen" },
  { value: "on", label: "On", hint: "For players far from the screen" },
] as const;

const VERIFY_OPTIONS = [
  { value: "on", label: "On", hint: "A second AI checks each question" },
  { value: "off", label: "Off", hint: "Faster, but mistakes can slip through" },
] as const;

const SCORING_OPTIONS: { value: ScoringMode; label: string; hint: string }[] = [
  {
    value: "most_correct",
    label: "Most correct",
    hint: "Most correct answers wins",
  },
  {
    value: "speed",
    label: "Speed",
    hint: "Fast correct answers score more",
  },
];

const LANGUAGE_OPTIONS = (Object.keys(LANGUAGE_NAMES) as Language[]).map(
  (value) => ({ value, label: LANGUAGE_NAMES[value] }),
);

const ANSWER_TIME_CHOICES = ANSWER_TIME_OPTIONS.map((value) => ({
  value,
  label: `${value} s`,
}));

const QUESTIONS_ERROR_TEXT: Record<
  Exclude<QuestionsResponse, { ok: true }>["error"],
  string
> = {
  invalid_request: "Something went wrong. Change the topic and try again.",
  not_host: "Only the host can make questions.",
  too_few_questions:
    "Too few good questions came out for this topic. Try again, pick a broader topic or an easier level.",
  busy: "The question service is busy. Wait a minute and try again.",
  llm_failed: "The questions could not be made. Try again.",
};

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

/** A row of buttons where one is chosen. */
function Choice<T extends string | number>({
  legend,
  options,
  value,
  onChange,
  columns,
}: {
  legend: string;
  options: { value: T; label: string; hint?: string }[];
  value: T;
  onChange: (value: T) => void;
  columns: string;
}) {
  return (
    <fieldset className="flex flex-col gap-2 text-left">
      <legend className="mb-2 font-semibold">{legend}</legend>
      <div className={`grid gap-2 ${columns}`}>
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={value === option.value}
            onClick={() => onChange(option.value)}
            className={`flex flex-col gap-1 rounded-xl p-3 text-left ${
              value === option.value
                ? "bg-violet-600 text-white"
                : "bg-foreground/5"
            }`}
          >
            <span className="font-bold">{option.label}</span>
            {option.hint && (
              <span className="text-sm opacity-80">{option.hint}</span>
            )}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

type Topic = { setId: string; title: string; areas: string[] };

type Step =
  | { step: "topic"; error?: string }
  | { step: "checking" }
  | ({ step: "generating" } & Topic)
  | ({ step: "ready"; questionCount: number; requested: number } & Topic)
  | ({ step: "failed"; error: string } & Topic);

// The host's controls between quizzes: a topic and the settings, the
// questions for them, and Start. The host sees the topic areas, never the
// questions (see "Game flow" in docs/SPEC.md).
export function QuizSetup({
  playerToken,
  settings,
  onSettingsChange,
  topic,
  onTopicChange,
  startLabel,
}: {
  playerToken: string;
  /** Kept by the parent, so the next quiz starts with the same choices. */
  settings: QuizSettings;
  onSettingsChange: (settings: QuizSettings) => void;
  topic: string;
  onTopicChange: (topic: string) => void;
  startLabel: string;
}) {
  const [state, setState] = useState<Step>({ step: "topic" });
  const [starting, setStarting] = useState(false);
  const [startFailed, setStartFailed] = useState(false);

  const change = <K extends keyof QuizSettings>(
    key: K,
    value: QuizSettings[K],
  ) => onSettingsChange({ ...settings, [key]: value });

  async function makeQuestions(found: Topic) {
    const requested = settings.questionCount;
    setState({ step: "generating", ...found });
    const result = await post<QuestionsResponse>("/api/questions", {
      playerToken,
      setId: found.setId,
      count: requested,
      verify: settings.verifyQuestions,
    });
    if (result?.ok) {
      setState({
        step: "ready",
        ...found,
        setId: result.setId,
        questionCount: result.questionCount,
        requested,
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
      language: settings.language,
      difficulty: settings.difficulty,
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
        scoringMode: settings.scoringMode,
        answerSeconds: settings.answerSeconds,
        questionSetId,
        questionTextOnPhones: settings.questionTextOnPhones,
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
        className="flex w-full max-w-sm flex-col gap-5"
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

        <fieldset disabled={checking} className="flex flex-col gap-5">
          <Choice
            legend="Difficulty"
            options={DIFFICULTIES}
            value={settings.difficulty}
            onChange={(value) => change("difficulty", value)}
            columns="grid-cols-2"
          />
          <label className="flex flex-col gap-2 text-left">
            <span className="font-semibold">
              Questions: {settings.questionCount}
            </span>
            <input
              type="range"
              min={QUESTION_COUNT_MIN}
              max={QUESTION_COUNT_MAX}
              step={1}
              value={settings.questionCount}
              onChange={(event) =>
                change("questionCount", Number(event.target.value))
              }
              className="accent-violet-600"
            />
          </label>
          <Choice
            legend="Question language"
            options={LANGUAGE_OPTIONS}
            value={settings.language}
            onChange={(value) => change("language", value)}
            columns="grid-cols-2"
          />
          <Choice
            legend="Question check (for testing)"
            options={[...VERIFY_OPTIONS]}
            value={settings.verifyQuestions ? "on" : "off"}
            onChange={(value) => change("verifyQuestions", value === "on")}
            columns="grid-cols-2"
          />
        </fieldset>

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

  const difficultyLabel = DIFFICULTIES.find(
    (difficulty) => difficulty.value === settings.difficulty,
  )?.label;
  const changeTopic = (
    <button
      type="button"
      onClick={() => setState({ step: "topic" })}
      disabled={starting}
      className="underline opacity-70"
    >
      Change topic or settings
    </button>
  );

  return (
    <div className="flex w-full max-w-sm flex-col gap-4">
      <section className="flex flex-col gap-2 rounded-xl bg-foreground/5 p-4">
        <p className="text-2xl font-bold">{state.title}</p>
        <p className="text-sm opacity-70">
          {difficultyLabel} · {LANGUAGE_NAMES[settings.language]}
          {!settings.verifyQuestions && " · Unchecked"}
        </p>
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
          Writing and checking questions… This can take a minute or two.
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
            {state.questionCount} questions ready.
            {state.questionCount < state.requested &&
              ` Fewer than the ${state.requested} asked for: not enough good questions came out.`}
          </p>
          <Choice
            legend="Answer time"
            options={ANSWER_TIME_CHOICES}
            value={settings.answerSeconds}
            onChange={(value) => change("answerSeconds", value)}
            columns="grid-cols-4"
          />
          <Choice
            legend="Scoring"
            options={SCORING_OPTIONS}
            value={settings.scoringMode}
            onChange={(value) => change("scoringMode", value)}
            columns="grid-cols-2"
          />
          <Choice
            legend="Question text on phones"
            options={[...QUESTION_TEXT_OPTIONS]}
            value={settings.questionTextOnPhones ? "on" : "off"}
            onChange={(value) => change("questionTextOnPhones", value === "on")}
            columns="grid-cols-2"
          />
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
