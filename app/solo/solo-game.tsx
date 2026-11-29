"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ANSWER_TIME_OPTIONS,
  COUNTDOWN_SECONDS,
  DEFAULT_ANSWER_TIME,
  DEFAULT_SCORING_MODE,
  SAMPLE_QUESTIONS,
  calculateSpeedPoints,
  prepareQuestions,
  summarizeSoloRun,
  type AnswerTimeSeconds,
  type ScoringMode,
  type SoloAnswer,
  type SoloQuestion,
} from "@/lib/game/solo";

type Phase = "setup" | "countdown" | "question" | "reveal" | "summary";

const OPTION_LABELS = ["A", "B", "C", "D"] as const;

function formatSeconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)}s`;
}

// Self-contained single-player quiz: setup, countdown, timed questions,
// reveal feedback, and a final score summary.
export function SoloGame() {
  const [answerTime, setAnswerTime] =
    useState<AnswerTimeSeconds>(DEFAULT_ANSWER_TIME);
  const [scoringMode, setScoringMode] =
    useState<ScoringMode>(DEFAULT_SCORING_MODE);

  const [phase, setPhase] = useState<Phase>("setup");
  const [questions, setQuestions] = useState<SoloQuestion[]>([]);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [countdown, setCountdown] = useState(COUNTDOWN_SECONDS);
  const [remainingMs, setRemainingMs] = useState(DEFAULT_ANSWER_TIME * 1000);
  const [answers, setAnswers] = useState<SoloAnswer[]>([]);

  const questionStartedAtRef = useRef<number>(0);
  const answeredRef = useRef(false);

  const currentQuestion = questions[questionIndex] ?? null;
  const lastAnswer = answers[questionIndex] ?? null;
  const timeLimitMs = answerTime * 1000;

  const beginQuestion = useCallback(
    (index: number) => {
      setQuestionIndex(index);
      setCountdown(COUNTDOWN_SECONDS);
      setRemainingMs(answerTime * 1000);
      answeredRef.current = false;
      setPhase("countdown");
    },
    [answerTime],
  );

  const startGame = useCallback(() => {
    setQuestions(prepareQuestions(SAMPLE_QUESTIONS));
    setAnswers([]);
    beginQuestion(0);
  }, [beginQuestion]);

  const recordAnswer = useCallback(
    (selectedIndex: number | null) => {
      if (!currentQuestion || answeredRef.current) return;
      answeredRef.current = true;

      const elapsedMs =
        selectedIndex === null
          ? timeLimitMs
          : Math.min(
              Math.max(
                Math.round(performance.now() - questionStartedAtRef.current),
                0,
              ),
              timeLimitMs,
            );
      const isCorrect =
        selectedIndex !== null &&
        selectedIndex === currentQuestion.correctIndex;
      const points = calculateSpeedPoints(isCorrect, elapsedMs, timeLimitMs);

      setAnswers((previous) => [
        ...previous,
        {
          questionId: currentQuestion.id,
          selectedIndex,
          correctIndex: currentQuestion.correctIndex,
          isCorrect,
          elapsedMs,
          points,
        },
      ]);
      setPhase("reveal");
    },
    [currentQuestion, timeLimitMs],
  );

  const handleNext = useCallback(() => {
    if (questionIndex + 1 < questions.length) {
      beginQuestion(questionIndex + 1);
    } else {
      setPhase("summary");
    }
  }, [beginQuestion, questionIndex, questions.length]);

  // 3-2-1 countdown before each question.
  useEffect(() => {
    if (phase !== "countdown") return;
    const timer = window.setTimeout(() => {
      if (countdown > 1) {
        setCountdown((value) => value - 1);
      } else {
        questionStartedAtRef.current = performance.now();
        setRemainingMs(timeLimitMs);
        setPhase("question");
      }
    }, 1000);

    return () => window.clearTimeout(timer);
  }, [phase, countdown, timeLimitMs]);

  // Live answer timer during a question.
  useEffect(() => {
    if (phase !== "question") return;
    const interval = window.setInterval(() => {
      const elapsed = performance.now() - questionStartedAtRef.current;
      const left = Math.max(0, timeLimitMs - elapsed);
      setRemainingMs(left);
      if (left <= 0) {
        recordAnswer(null);
      }
    }, 50);

    return () => window.clearInterval(interval);
  }, [phase, timeLimitMs, recordAnswer]);

  // Keyboard shortcuts: 1-4 to answer, Enter/Space to continue after reveal.
  useEffect(() => {
    if (phase !== "question" && phase !== "reveal") return;

    function handleKeyDown(event: KeyboardEvent) {
      if (phase === "question") {
        const optionIndex = Number(event.key) - 1;
        if (optionIndex >= 0 && optionIndex < 4) {
          recordAnswer(optionIndex);
        }
      } else if (
        phase === "reveal" &&
        (event.key === "Enter" || event.key === " ")
      ) {
        event.preventDefault();
        handleNext();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [phase, recordAnswer, handleNext]);

  if (phase === "setup") {
    return (
      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center gap-8 p-6">
        <header className="flex flex-col gap-2 text-center">
          <p className="text-sm font-semibold uppercase tracking-widest opacity-60">
            Single player
          </p>
          <h1 className="text-4xl font-black tracking-tight">
            General Knowledge
          </h1>
          <p className="opacity-70">
            {SAMPLE_QUESTIONS.length} questions. Answer before the timer runs
            out.
          </p>
        </header>

        <section className="flex flex-col gap-6 rounded-2xl border border-foreground/15 bg-foreground/5 p-6">
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 font-semibold">Answer time</legend>
            <div className="grid grid-cols-4 gap-2">
              {ANSWER_TIME_OPTIONS.map((seconds) => (
                <button
                  key={seconds}
                  type="button"
                  aria-pressed={answerTime === seconds}
                  onClick={() => setAnswerTime(seconds)}
                  className={`rounded-xl py-3 font-semibold transition ${
                    answerTime === seconds
                      ? "bg-violet-600 text-white"
                      : "bg-foreground/10 hover:bg-foreground/15"
                  }`}
                >
                  {seconds} s
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 font-semibold">Scoring mode</legend>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={scoringMode === "most_correct"}
                onClick={() => setScoringMode("most_correct")}
                className={`rounded-xl p-3 text-left transition ${
                  scoringMode === "most_correct"
                    ? "bg-violet-600 text-white"
                    : "bg-foreground/10 hover:bg-foreground/15"
                }`}
              >
                <span className="block font-semibold">Most correct</span>
                <span className="text-xs opacity-80">
                  Count right answers &amp; time
                </span>
              </button>
              <button
                type="button"
                aria-pressed={scoringMode === "speed"}
                onClick={() => setScoringMode("speed")}
                className={`rounded-xl p-3 text-left transition ${
                  scoringMode === "speed"
                    ? "bg-violet-600 text-white"
                    : "bg-foreground/10 hover:bg-foreground/15"
                }`}
              >
                <span className="block font-semibold">Speed</span>
                <span className="text-xs opacity-80">
                  500–1,000 pts per answer
                </span>
              </button>
            </div>
          </fieldset>
        </section>

        <div className="flex flex-col items-center gap-4">
          <button
            type="button"
            onClick={startGame}
            className="w-full rounded-xl bg-violet-600 py-4 text-xl font-bold text-white transition hover:bg-violet-700"
          >
            Start quiz
          </button>
          <Link
            href="/"
            className="text-base font-medium opacity-70 underline-offset-4 hover:opacity-100 hover:underline"
          >
            ← Back to mode selection
          </Link>
        </div>
      </main>
    );
  }

  if (phase === "countdown") {
    return (
      <main className="flex flex-1 flex-col items-center justify-center gap-6 p-8 text-center">
        <p className="text-xl font-semibold uppercase tracking-widest opacity-60">
          Question {questionIndex + 1} of {questions.length}
        </p>
        <p className="text-9xl font-black tabular-nums text-violet-600">
          {countdown}
        </p>
        <p className="text-lg opacity-70">Get ready…</p>
      </main>
    );
  }

  if (phase === "summary") {
    const summary = summarizeSoloRun(answers);

    return (
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-8 p-6 py-10">
        <header className="flex flex-col items-center gap-2 text-center">
          <p className="text-sm font-semibold uppercase tracking-widest opacity-60">
            Quiz complete
          </p>
          <h1 className="text-5xl font-black tracking-tight">
            {summary.correctCount} / {summary.totalQuestions}
          </h1>
          <p className="text-lg opacity-70">
            {scoringMode === "speed"
              ? `${summary.totalPoints.toLocaleString()} points`
              : summary.correctCount > 0
                ? `Total time on correct answers: ${formatSeconds(summary.totalCorrectTimeMs)}`
                : "Better luck next time!"}
          </p>
        </header>

        <section className="grid grid-cols-3 gap-3 text-center">
          <div className="rounded-2xl bg-foreground/5 p-4">
            <p className="text-2xl font-bold tabular-nums">
              {Math.round(
                (summary.correctCount / Math.max(summary.totalQuestions, 1)) *
                  100,
              )}
              %
            </p>
            <p className="text-sm opacity-65">Accuracy</p>
          </div>
          <div className="rounded-2xl bg-foreground/5 p-4">
            <p className="text-2xl font-bold tabular-nums">
              {summary.longestStreak}
            </p>
            <p className="text-sm opacity-65">Best streak</p>
          </div>
          <div className="rounded-2xl bg-foreground/5 p-4">
            <p className="text-2xl font-bold tabular-nums">
              {scoringMode === "speed"
                ? summary.totalPoints.toLocaleString()
                : formatSeconds(summary.totalCorrectTimeMs)}
            </p>
            <p className="text-sm opacity-65">
              {scoringMode === "speed" ? "Points" : "Correct time"}
            </p>
          </div>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-bold">Review</h2>
          <ol className="flex flex-col gap-2">
            {questions.map((question, index) => {
              const answer = answers[index];
              const isCorrect = answer?.isCorrect ?? false;
              const chosenText =
                answer && answer.selectedIndex !== null
                  ? question.options[answer.selectedIndex]
                  : "No answer";

              return (
                <li
                  key={question.id}
                  className="flex flex-col gap-1 rounded-xl border border-foreground/10 bg-foreground/5 p-4"
                >
                  <div className="flex items-start justify-between gap-4">
                    <p className="font-semibold">
                      {index + 1}. {question.prompt}
                    </p>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                        isCorrect
                          ? "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300"
                          : "bg-red-500/20 text-red-700 dark:text-red-300"
                      }`}
                    >
                      {isCorrect ? "Correct" : "Wrong"}
                    </span>
                  </div>
                  <p className="text-sm opacity-75">
                    Answer:{" "}
                    <strong>{question.options[question.correctIndex]}</strong>
                    {!isCorrect && ` · Your answer: ${chosenText}`}
                  </p>
                </li>
              );
            })}
          </ol>
        </section>

        <div className="flex flex-col gap-3 sm:flex-row">
          <button
            type="button"
            onClick={startGame}
            className="flex-1 rounded-xl bg-violet-600 py-4 text-lg font-bold text-white transition hover:bg-violet-700"
          >
            Play again
          </button>
          <button
            type="button"
            onClick={() => setPhase("setup")}
            className="flex-1 rounded-xl border border-foreground/15 bg-foreground/5 py-4 text-lg font-semibold transition hover:bg-foreground/10"
          >
            Change settings
          </button>
        </div>

        <div className="text-center">
          <Link
            href="/"
            className="text-base font-medium opacity-70 underline-offset-4 hover:opacity-100 hover:underline"
          >
            ← Back to mode selection
          </Link>
        </div>
      </main>
    );
  }

  // Question and reveal phases share the same layout so options don't jump.
  if (!currentQuestion) return null;

  const runningSummary = summarizeSoloRun(answers);
  const progressPercent = Math.max(
    0,
    Math.min(100, (remainingMs / timeLimitMs) * 100),
  );
  const secondsLeft = Math.ceil(remainingMs / 1000);
  const isReveal = phase === "reveal";

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-between gap-8 p-6 py-8">
      <header className="flex flex-col gap-4">
        <div className="flex items-center justify-between text-sm font-semibold">
          <span className="opacity-70">
            Question {questionIndex + 1} / {questions.length}
          </span>
          <span className="tabular-nums opacity-70">
            {scoringMode === "speed"
              ? `${runningSummary.totalPoints.toLocaleString()} pts`
              : `${runningSummary.correctCount} correct`}
          </span>
        </div>

        <div className="flex items-center gap-3">
          <div className="h-3 flex-1 overflow-hidden rounded-full bg-foreground/10">
            <div
              className={`h-full transition-[width] duration-75 ${
                secondsLeft <= 3 && !isReveal ? "bg-red-500" : "bg-violet-600"
              }`}
              style={{ width: `${isReveal ? 0 : progressPercent}%` }}
            />
          </div>
          <span className="w-10 text-right font-mono text-lg font-bold tabular-nums">
            {isReveal ? "0s" : `${secondsLeft}s`}
          </span>
        </div>
      </header>

      <section className="flex flex-col gap-6">
        <h1 className="text-center text-3xl font-bold leading-snug sm:text-4xl">
          {currentQuestion.prompt}
        </h1>

        <div className="grid gap-3 sm:grid-cols-2">
          {currentQuestion.options.map((option, index) => {
            const isCorrectOption = index === currentQuestion.correctIndex;
            const isSelected = lastAnswer?.selectedIndex === index;

            let buttonStyle =
              "border-foreground/15 bg-foreground/5 hover:bg-foreground/10";
            if (isReveal) {
              if (isCorrectOption) {
                buttonStyle =
                  "border-emerald-500 bg-emerald-500/20 text-emerald-900 dark:text-emerald-100";
              } else if (isSelected) {
                buttonStyle =
                  "border-red-500 bg-red-500/20 text-red-900 dark:text-red-100";
              } else {
                buttonStyle = "border-foreground/10 bg-foreground/5 opacity-45";
              }
            }

            return (
              <button
                key={option}
                type="button"
                disabled={isReveal}
                onClick={() => recordAnswer(index)}
                className={`flex items-center gap-4 rounded-2xl border-2 p-5 text-left text-lg font-semibold transition ${buttonStyle}`}
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-foreground/10 font-mono text-base font-bold">
                  {OPTION_LABELS[index]}
                </span>
                <span>{option}</span>
              </button>
            );
          })}
        </div>
      </section>

      <footer className="flex min-h-20 flex-col items-center justify-center gap-4">
        {isReveal && lastAnswer ? (
          <>
            <p className="text-xl font-bold">
              {lastAnswer.isCorrect
                ? scoringMode === "speed"
                  ? `Correct! +${lastAnswer.points} pts`
                  : `Correct! (${formatSeconds(lastAnswer.elapsedMs)})`
                : lastAnswer.selectedIndex === null
                  ? "Time's up!"
                  : "Wrong answer"}
            </p>
            <button
              type="button"
              onClick={handleNext}
              className="w-full max-w-xs rounded-xl bg-violet-600 py-3.5 text-lg font-bold text-white transition hover:bg-violet-700"
            >
              {questionIndex + 1 < questions.length
                ? "Next question"
                : "See results"}
            </button>
          </>
        ) : (
          <p className="text-sm opacity-50">
            Tip: you can also press keys 1–4 to answer.
          </p>
        )}
      </footer>
    </main>
  );
}
