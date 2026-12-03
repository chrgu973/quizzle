"use client";

import { useEffect, useState, type ReactNode } from "react";
import { AnswerOption } from "@/components/answer-option";
import { PlayerAvatar } from "@/components/player-avatar";
import { useWakeLock } from "@/components/use-wake-lock";
import { OPTION_LABELS } from "@/lib/game/questions";
import {
  getMyAnswer,
  pauseGame,
  resumeGame,
  submitAnswer,
  voidQuestion,
  type AnswerError,
} from "@/lib/supabase/game";
import type { Player, RoomState } from "@/lib/supabase/lobby";
import { useCurrentQuestion } from "@/lib/supabase/use-current-question";
import { useQuiz } from "@/lib/supabase/use-quiz";
import { QuizSetup, defaultQuizSettings } from "./quiz-setup";

const ANSWER_ERROR_TEXT: Record<AnswerError, string> = {
  question_not_open: "Time's up.",
  paused: "The game is paused.",
  too_late: "Time's up.",
  already_answered: "You have already answered.",
  unknown: "Your answer could not be sent. Try again.",
};

type MyAnswer = {
  /** Which quiz and question this answer belongs to. */
  key: string;
  option: number;
  status: "sending" | "saved" | "failed";
  error?: string;
};

const questionKey = (room: RoomState) =>
  `${room.quiz_number}:${room.question_number}`;

// A phone after joining. Follows the room's phase: waiting, get ready,
// options, result, quiz over. The host also gets the start controls, and
// pause and void during a quiz.
export function PlayerGame({
  room,
  player,
  playerToken,
}: {
  room: RoomState;
  player: Player;
  playerToken: string;
}) {
  const [answer, setAnswer] = useState<MyAnswer | null>(null);
  // Kept here so the host's choice stays the same for the next quiz.
  const [settings, setSettings] = useState(defaultQuizSettings);
  // The last topic, so "Start next quiz" can reuse it.
  const [topic, setTopic] = useState("");

  useWakeLock();

  // Only the answer to the current question counts.
  const key = questionKey(room);
  const myAnswer = answer?.key === key ? answer : null;

  // After a reload, show the answer this phone already gave to the current
  // question, so the player can't (and doesn't try to) answer twice.
  const answering = room.phase === "question" || room.phase === "reveal";
  const { id: roomId, quiz_number: quizNumber } = room;
  const questionNumber = room.question_number;
  useEffect(() => {
    if (!answering) return;
    let active = true;
    getMyAnswer(roomId, quizNumber, questionNumber, player.id).then(
      (option) => {
        if (!active || option === null) return;
        setAnswer((current) =>
          current?.key === key && current.status !== "failed"
            ? current
            : { key, option, status: "saved" },
        );
      },
      (error: unknown) => console.error("Could not load your answer", error),
    );
    return () => {
      active = false;
    };
  }, [answering, roomId, quizNumber, questionNumber, player.id, key]);
  const question = useCurrentQuestion(room);
  // The settings of the quiz that is on, for "question text on phones".
  const quiz = useQuiz(room.id, room.quiz_number);
  const questionText = quiz?.question_text_on_phones ? question?.text : null;

  async function choose(option: number) {
    setAnswer({ key, option, status: "sending" });
    const result = await submitAnswer(playerToken, option);
    setAnswer(
      result.ok
        ? { key, option, status: "saved" }
        : {
            key,
            option,
            status: "failed",
            error: ANSWER_ERROR_TEXT[result.error],
          },
    );
  }

  const hostControls = player.is_host && (
    <QuizSetup
      // A fresh setup for each quiz: the last set has been played.
      key={room.quiz_number}
      playerToken={playerToken}
      settings={settings}
      onSettingsChange={setSettings}
      topic={topic}
      onTopicChange={setTopic}
      startLabel={room.phase === "results" ? "Start next quiz" : "Start"}
    />
  );

  if (room.phase === "lobby") {
    return (
      <Waiting player={player}>
        {hostControls || (
          <p className="opacity-70">
            Look at the big screen and wait for the host to start the quiz.
          </p>
        )}
      </Waiting>
    );
  }

  if (room.phase === "results") {
    return (
      <Waiting player={player} title="Quiz over!">
        <p className="opacity-70">Look at the big screen for the results.</p>
        {hostControls}
      </Waiting>
    );
  }

  const content = questionPhase();
  // The host also plays, with their controls above the game.
  return player.is_host ? (
    <div className="flex flex-1 flex-col">
      <HostGameBar room={room} playerToken={playerToken} />
      {content}
    </div>
  ) : (
    content
  );

  // What the phone shows during the countdown, the question and the reveal.
  function questionPhase(): ReactNode {
    // The question loads at the start of each phase.
    const loading = (
      <main className="flex flex-1 items-center justify-center p-8 opacity-70">
        Loading…
      </main>
    );

    if (room.paused_at !== null) {
      return (
        <main className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
          <p className="text-5xl font-black">Paused</p>
          <p className="opacity-70">
            {player.is_host
              ? "Tap Resume to continue."
              : "The host will continue soon."}
          </p>
        </main>
      );
    }

    switch (room.phase) {
      case "countdown":
        return (
          <main className="flex flex-1 flex-col items-center justify-center gap-4 p-8">
            <p className="opacity-70">Question {room.question_number + 1}</p>
            <p className="text-4xl font-black">Get ready!</p>
          </main>
        );

      case "question":
        if (!question) return loading;
        if (myAnswer && myAnswer.status !== "failed") {
          return (
            <main className="flex flex-1 flex-col items-center justify-center gap-6 p-8 text-center">
              <AnswerOption
                index={myAnswer.option}
                text={question.options[myAnswer.option]}
                className="text-3xl"
              />
              <p className="text-xl">
                {myAnswer.status === "sending"
                  ? "Sending…"
                  : "Answer locked in"}
              </p>
              {questionText && <p className="opacity-70">{questionText}</p>}
            </main>
          );
        }
        return (
          <main className="flex flex-1 flex-col gap-4 p-4">
            {questionText ? (
              <h1 className="text-center text-2xl font-bold">{questionText}</h1>
            ) : (
              <p className="text-center opacity-70">
                Read the question on the big screen.
              </p>
            )}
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
        if (room.question_voided) {
          return (
            <main className="flex flex-1 flex-col items-center justify-center gap-4 bg-amber-500/15 p-8 text-center">
              <p className="text-5xl font-black">Question voided</p>
              <p className="text-xl">It doesn&apos;t count for anyone.</p>
            </main>
          );
        }
        if (question?.correct == null) return loading;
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
            {!correct && (
              <p className="text-xl">The answer was {correctLabel}</p>
            )}
          </main>
        );
      }

      default:
        return null;
    }
  }
}

// The host's controls during a quiz: pause or resume, and void the current
// question (during the question or its reveal). Void needs a second tap.
function HostGameBar({
  room,
  playerToken,
}: {
  room: RoomState;
  playerToken: string;
}) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  // The question the host tapped "Void" for once, waiting for the second tap.
  const [confirmingFor, setConfirmingFor] = useState<string | null>(null);

  const paused = room.paused_at !== null;
  const canVoid =
    (room.phase === "question" || room.phase === "reveal") &&
    !room.question_voided;
  const confirming = canVoid && confirmingFor === questionKey(room);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setFailed(false);
    try {
      await action();
    } catch (error) {
      console.error("Host action failed", error);
      setFailed(true);
    }
    setBusy(false);
  }

  function onVoid() {
    if (!confirming) {
      setConfirmingFor(questionKey(room));
      return;
    }
    setConfirmingFor(null);
    void run(() => voidQuestion(playerToken));
  }

  return (
    <div className="flex flex-col gap-2 border-b border-foreground/10 p-3">
      <div className="flex gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            run(() =>
              paused ? resumeGame(playerToken) : pauseGame(playerToken),
            )
          }
          className="flex-1 rounded-xl bg-violet-600 py-3 font-bold text-white disabled:opacity-50"
        >
          {paused ? "Resume" : "Pause"}
        </button>
        {canVoid && (
          <button
            type="button"
            disabled={busy}
            onClick={onVoid}
            className={`flex-1 rounded-xl py-3 font-bold disabled:opacity-50 ${
              confirming ? "bg-red-600 text-white" : "bg-foreground/10"
            }`}
          >
            {confirming ? "Tap again to void" : "Void question"}
          </button>
        )}
      </div>
      {failed && (
        <p role="alert" className="text-center text-sm">
          That didn&apos;t work. Try again.
        </p>
      )}
    </div>
  );
}

function Waiting({
  player,
  title,
  children,
}: {
  player: Player;
  title?: string;
  children: ReactNode;
}) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 p-8 text-center">
      <PlayerAvatar avatar={player.avatar} className="text-9xl" />
      <p className="text-3xl font-bold">{player.nickname}</p>
      <p className="text-xl">
        {title ?? (player.is_host ? "You're the host!" : "You're in!")}
      </p>
      {children}
    </main>
  );
}
