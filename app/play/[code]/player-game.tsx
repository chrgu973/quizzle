"use client";

import { useEffect, useState, type ReactNode } from "react";
import { AnswerOption } from "@/components/answer-option";
import { CenteredMessage } from "@/components/centered-message";
import { PlayerAvatar } from "@/components/player-avatar";
import { useWakeLock } from "@/components/use-wake-lock";
import { OPTION_LABELS, QUESTIONS, getQuestion } from "@/lib/game/questions";
import type { ScoringMode } from "@/lib/game/scoring";
import { DEFAULT_SCORING_MODE } from "@/lib/game/solo";
import { ANSWER_SECONDS } from "@/lib/game/timing";
import {
  getMyAnswer,
  pauseGame,
  resumeGame,
  startQuiz,
  submitAnswer,
  voidQuestion,
  type AnswerError,
} from "@/lib/supabase/game";
import type { Player, RoomState } from "@/lib/supabase/lobby";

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
  const [scoringMode, setScoringMode] =
    useState<ScoringMode>(DEFAULT_SCORING_MODE);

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
  const question = getQuestion(room.question_number);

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
    <StartControls
      playerToken={playerToken}
      scoringMode={scoringMode}
      onScoringModeChange={setScoringMode}
      label={room.phase === "results" ? "Start next quiz" : "Start"}
    />
  );

  if (room.phase === "lobby") {
    return (
      <Waiting player={player}>
        {hostControls || (
          <p className="opacity-70">
            Look at the big screen and wait for the quiz to start.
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

  if (!question) {
    return <CenteredMessage title="This question is missing" />;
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
    if (!question) return null;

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
        if (room.question_voided) {
          return (
            <main className="flex flex-1 flex-col items-center justify-center gap-4 bg-amber-500/15 p-8 text-center">
              <p className="text-5xl font-black">Question voided</p>
              <p className="text-xl">It doesn&apos;t count for anyone.</p>
            </main>
          );
        }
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

const SCORING_OPTIONS: { mode: ScoringMode; label: string; hint: string }[] = [
  {
    mode: "most_correct",
    label: "Most correct",
    hint: "Most correct answers wins",
  },
  { mode: "speed", label: "Speed", hint: "Fast correct answers score more" },
];

// The host's controls between quizzes. Scoring mode is the only setting for
// now; the other settings come later.
function StartControls({
  playerToken,
  scoringMode,
  onScoringModeChange,
  label,
}: {
  playerToken: string;
  scoringMode: ScoringMode;
  onScoringModeChange: (mode: ScoringMode) => void;
  label: string;
}) {
  const [starting, setStarting] = useState(false);
  const [failed, setFailed] = useState(false);

  async function start() {
    setStarting(true);
    setFailed(false);
    try {
      await startQuiz(playerToken, {
        scoringMode,
        questionCount: QUESTIONS.length,
        answerSeconds: ANSWER_SECONDS,
      });
    } catch (error) {
      console.error("Could not start the quiz", error);
      setFailed(true);
    }
    setStarting(false);
  }

  return (
    <div className="flex w-full max-w-sm flex-col gap-3">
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
        {starting ? "Starting…" : label}
      </button>
      <p className="text-sm opacity-60">
        {QUESTIONS.length} questions, {ANSWER_SECONDS} seconds each.
      </p>
    </div>
  );
}
