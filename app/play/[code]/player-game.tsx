"use client";

import { useState, type ReactNode } from "react";
import { AnswerOption } from "@/components/answer-option";
import { PlayerAvatar } from "@/components/player-avatar";
import { HARDCODED_QUESTION, OPTION_LABELS } from "@/lib/game/questions";
import { startQuiz, submitAnswer, type AnswerError } from "@/lib/supabase/game";
import type { Player, RoomState } from "@/lib/supabase/lobby";

const ANSWER_ERROR_TEXT: Record<AnswerError, string> = {
  question_not_open: "Time's up.",
  too_late: "Time's up.",
  already_answered: "You have already answered.",
  unknown: "Your answer could not be sent. Try again.",
};

type MyAnswer = {
  quizNumber: number;
  option: number;
  status: "sending" | "saved" | "failed";
  error?: string;
};

// A phone after joining. Follows the room's phase: waiting, get ready,
// options, result. The host also gets the Start button.
export function PlayerGame({
  room,
  player,
  playerToken,
}: {
  room: RoomState;
  player: Player;
  playerToken: string;
}) {
  const question = HARDCODED_QUESTION;
  const [answer, setAnswer] = useState<MyAnswer | null>(null);
  // Only the answer for the current quiz counts.
  const myAnswer = answer?.quizNumber === room.quiz_number ? answer : null;

  async function choose(option: number) {
    const quizNumber = room.quiz_number;
    setAnswer({ quizNumber, option, status: "sending" });
    const result = await submitAnswer(playerToken, option);
    setAnswer(
      result.ok
        ? { quizNumber, option, status: "saved" }
        : {
            quizNumber,
            option,
            status: "failed",
            error: ANSWER_ERROR_TEXT[result.error],
          },
    );
  }

  switch (room.phase) {
    case "lobby":
      return (
        <Waiting player={player}>
          {player.is_host ? (
            <StartButton playerToken={playerToken} />
          ) : (
            <p className="opacity-70">
              Look at the big screen and wait for the quiz to start.
            </p>
          )}
        </Waiting>
      );

    case "countdown":
      return (
        <main className="flex flex-1 items-center justify-center p-8">
          <p className="text-4xl font-black">Get ready!</p>
        </main>
      );

    case "question":
      if (myAnswer && myAnswer.status !== "failed") {
        return (
          <main className="flex flex-1 flex-col items-center justify-center gap-6 p-8 text-center">
            <AnswerOption
              index={myAnswer.option}
              text={question.options[myAnswer.option]}
              className="text-3xl"
            />
            <p className="text-xl">
              {myAnswer.status === "sending" ? "Sending…" : "Answer locked in"}
            </p>
          </main>
        );
      }
      return (
        <main className="flex flex-1 flex-col gap-4 p-4">
          <p className="text-center opacity-70">
            Read the question on the big screen.
          </p>
          {myAnswer?.error && (
            <p
              role="alert"
              className="rounded-xl bg-red-500/15 p-3 text-center"
            >
              {myAnswer.error}
            </p>
          )}
          <div className="grid flex-1 grid-cols-1 gap-4 text-2xl">
            {question.options.map((text, index) => (
              <button
                key={index}
                type="button"
                onClick={() => choose(index)}
                className="flex"
              >
                <AnswerOption index={index} text={text} className="flex-1" />
              </button>
            ))}
          </div>
        </main>
      );

    case "reveal": {
      const saved = myAnswer?.status === "saved" ? myAnswer : null;
      const correct = saved?.option === question.correct;
      const correctLabel = `${OPTION_LABELS[question.correct]}: ${
        question.options[question.correct]
      }`;
      return (
        <main
          className={`flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center ${
            correct ? "bg-emerald-600/25" : "bg-red-600/15"
          }`}
        >
          <p className="text-6xl font-black">
            {correct ? "Correct!" : saved ? "Wrong" : "No answer"}
          </p>
          {!correct && <p className="text-xl">The answer was {correctLabel}</p>}
        </main>
      );
    }
  }
}

function Waiting({
  player,
  children,
}: {
  player: Player;
  children: ReactNode;
}) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 p-8 text-center">
      <PlayerAvatar avatar={player.avatar} className="text-9xl" />
      <p className="text-3xl font-bold">{player.nickname}</p>
      <p className="text-xl">
        {player.is_host ? "You're the host!" : "You're in!"}
      </p>
      {children}
    </main>
  );
}

function StartButton({ playerToken }: { playerToken: string }) {
  const [starting, setStarting] = useState(false);
  const [failed, setFailed] = useState(false);

  async function start() {
    setStarting(true);
    setFailed(false);
    try {
      await startQuiz(playerToken);
    } catch (error) {
      console.error("Could not start the quiz", error);
      setFailed(true);
    }
    setStarting(false);
  }

  return (
    <div className="flex w-full max-w-sm flex-col gap-3">
      <p className="opacity-70">Start when everyone is in.</p>
      {failed && (
        <p role="alert" className="rounded-xl bg-red-500/15 p-3">
          Could not start the quiz. Try again.
        </p>
      )}
      <button
        type="button"
        onClick={start}
        disabled={starting}
        className="rounded-xl bg-violet-600 py-4 text-xl font-bold text-white disabled:opacity-50"
      >
        {starting ? "Starting…" : "Start"}
      </button>
    </div>
  );
}
