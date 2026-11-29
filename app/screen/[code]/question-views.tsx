"use client";

import { useEffect, useState, type ReactNode } from "react";
import { AnswerOption } from "@/components/answer-option";
import { PlayerCard } from "@/components/player-card";
import { SecondsLeft } from "@/components/seconds-left";
import { HARDCODED_QUESTION, type Question } from "@/lib/game/questions";
import { ANSWER_SECONDS, COUNTDOWN_SECONDS } from "@/lib/game/timing";
import { getAnswers, type Answer } from "@/lib/supabase/game";
import type { Player, RoomState } from "@/lib/supabase/lobby";

// The shared screen during a question: countdown, question, reveal.

export function CountdownView() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6">
      <p className="text-4xl font-bold">Get ready!</p>
      <SecondsLeft
        seconds={COUNTDOWN_SECONDS}
        className="text-[12rem] font-black"
      />
    </main>
  );
}

function QuestionLayout({
  question,
  top,
  correct,
  children,
}: {
  question: Question;
  top: ReactNode;
  /** Set at the reveal: fades out the wrong options. */
  correct?: number;
  children?: ReactNode;
}) {
  return (
    <main className="flex flex-1 flex-col gap-10 p-10">
      <div className="flex items-start justify-between gap-8">
        <h1 className="text-5xl font-bold leading-tight">{question.text}</h1>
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

export function QuestionView() {
  return (
    <QuestionLayout
      question={HARDCODED_QUESTION}
      top={
        <SecondsLeft
          seconds={ANSWER_SECONDS}
          className="flex size-28 shrink-0 items-center justify-center rounded-full bg-violet-600 text-6xl font-black text-white"
        />
      }
    />
  );
}

type AnswersState = Map<string, Answer> | "loading" | "error";

export function RevealView({
  room,
  players,
}: {
  room: RoomState;
  players: Player[];
}) {
  const question = HARDCODED_QUESTION;
  const [answers, setAnswers] = useState<AnswersState>("loading");

  useEffect(() => {
    let active = true;
    getAnswers(room.id, room.quiz_number).then(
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
  }, [room.id, room.quiz_number]);

  return (
    <QuestionLayout
      question={question}
      correct={question.correct}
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
