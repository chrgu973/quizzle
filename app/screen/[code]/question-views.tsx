"use client";

import { useEffect, useState, type ReactNode } from "react";
import { AnswerOption } from "@/components/answer-option";
import { PlayerCard } from "@/components/player-card";
import { SecondsLeft } from "@/components/seconds-left";
import type { Question } from "@/lib/game/questions";
import { COUNTDOWN_SECONDS } from "@/lib/game/timing";
import { getAnswers, type Answer } from "@/lib/supabase/game";
import type { Player, RoomState } from "@/lib/supabase/lobby";

// The shared screen during a question: countdown, question, reveal.

/** "Question 3 of 10" */
export type Progress = { number: number; count: number };

function ProgressLabel({ progress }: { progress: Progress }) {
  return (
    <p className="text-xl font-semibold uppercase tracking-widest opacity-60">
      Question {progress.number} of {progress.count}
    </p>
  );
}

export function CountdownView({
  progress,
  paused,
}: {
  progress: Progress;
  paused: boolean;
}) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6">
      <ProgressLabel progress={progress} />
      <p className="text-4xl font-bold">Get ready!</p>
      <SecondsLeft
        seconds={COUNTDOWN_SECONDS}
        paused={paused}
        className="text-[12rem] font-black"
      />
    </main>
  );
}

function QuestionLayout({
  question,
  progress,
  top,
  correct,
  children,
}: {
  question: Question;
  progress: Progress;
  top: ReactNode;
  /** Set at the reveal: fades out the wrong options. */
  correct?: number;
  children?: ReactNode;
}) {
  return (
    <main className="flex flex-1 flex-col gap-10 p-10">
      <div className="flex items-start justify-between gap-8">
        <div className="flex flex-col gap-3">
          <ProgressLabel progress={progress} />
          <h1 className="text-5xl font-bold leading-tight">{question.text}</h1>
        </div>
        {top}
      </div>
      <div className="grid grid-cols-2 gap-6 text-4xl">
        {question.options.map((text, index) => (
          <AnswerOption
            key={index}
            index={index}
            text={text}
            dimmed={correct !== undefined && index !== correct}
            className="min-h-28"
          />
        ))}
      </div>
      {children}
    </main>
  );
}

export function QuestionView({
  question,
  progress,
  answerSeconds,
  paused,
}: {
  question: Question;
  progress: Progress;
  answerSeconds: number;
  paused: boolean;
}) {
  return (
    <QuestionLayout
      question={question}
      progress={progress}
      top={
        <SecondsLeft
          seconds={answerSeconds}
          paused={paused}
          className="flex size-28 shrink-0 items-center justify-center rounded-full bg-violet-600 text-6xl font-black text-white"
        />
      }
    />
  );
}

type AnswersState = Map<string, Answer> | "loading" | "error";

export function RevealView({
  room,
  question,
  progress,
  players,
}: {
  room: RoomState;
  question: Question;
  progress: Progress;
  players: Player[];
}) {
  const [answers, setAnswers] = useState<AnswersState>("loading");

  useEffect(() => {
    let active = true;
    getAnswers(room.id, room.quiz_number, room.question_number).then(
      (list) => {
        if (active) {
          setAnswers(new Map(list.map((answer) => [answer.player_id, answer])));
        }
      },
      (error: unknown) => {
        console.error("Could not load the answers", error);
        if (active) setAnswers("error");
      },
    );
    return () => {
      active = false;
    };
  }, [room.id, room.quiz_number, room.question_number]);

  if (room.question_voided) {
    return (
      <QuestionLayout
        question={question}
        progress={progress}
        top={<p className="shrink-0 text-4xl font-bold">Voided</p>}
      >
        <p className="rounded-2xl bg-amber-500/15 p-6 text-center text-3xl font-bold">
          The host voided this question. It doesn&apos;t count for anyone.
        </p>
      </QuestionLayout>
    );
  }

  return (
    <QuestionLayout
      question={question}
      progress={progress}
      correct={question.correct ?? undefined}
      top={<p className="shrink-0 text-4xl font-bold">Answer</p>}
    >
      {answers === "error" && (
        <p className="text-center text-xl">Could not load the answers.</p>
      )}
      {answers instanceof Map && (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-4">
          {players.map((player) => {
            const answer = answers.get(player.id);
            const isCorrect = answer?.option === question.correct;
            return (
              <PlayerCard
                key={player.id}
                player={player}
                className={isCorrect ? "bg-emerald-600/25" : "bg-red-600/15"}
                badge={
                  <span className="text-lg font-semibold">
                    {isCorrect
                      ? "✓ Correct"
                      : answer
                        ? "✗ Wrong"
                        : "✗ No answer"}
                  </span>
                }
              />
            );
          })}
        </ul>
      )}
    </QuestionLayout>
  );
}
