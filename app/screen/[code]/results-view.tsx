"use client";

import { useEffect, useState } from "react";
import { PlayerAvatar } from "@/components/player-avatar";
import { QUESTIONS } from "@/lib/game/questions";
import {
  countedQuestions,
  rankPlayers,
  type PlayerResult,
} from "@/lib/game/scoring";
import {
  getAnswers,
  getVoidedQuestions,
  type Answer,
  type Quiz,
} from "@/lib/supabase/game";
import type { Player, RoomState } from "@/lib/supabase/lobby";

const SCORING_LABELS = { most_correct: "Most correct", speed: "Speed" };

function formatSeconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)} s`;
}

// The shared screen after the last question: the final leaderboard. Joining
// is open again, and the host can start the next quiz.
export function ResultsView({
  room,
  quiz,
  players,
}: {
  room: RoomState;
  quiz: Quiz;
  players: Player[];
}) {
  const [loaded, setLoaded] = useState<
    { answers: Answer[]; voided: number[] } | "loading" | "error"
  >("loading");

  useEffect(() => {
    let active = true;
    Promise.all([
      getAnswers(room.id, quiz.quiz_number),
      getVoidedQuestions(room.id, quiz.quiz_number),
    ]).then(
      ([answers, voided]) => {
        if (active) setLoaded({ answers, voided });
      },
      (error: unknown) => {
        console.error("Could not load the answers", error);
        if (active) setLoaded("error");
      },
    );
    return () => {
      active = false;
    };
  }, [room.id, quiz.quiz_number]);

  if (loaded === "loading") {
    return <main className="flex-1" />;
  }

  const voided = loaded === "error" ? [] : loaded.voided;
  // Voided questions count for nobody, so "7/9 correct" if one was voided.
  const counted = countedQuestions(quiz.question_count, voided);
  const ranked =
    loaded === "error"
      ? null
      : rankPlayers({
          scoringMode: quiz.scoring_mode,
          answerSeconds: quiz.answer_seconds,
          correctOptions: QUESTIONS.slice(0, quiz.question_count).map(
            (question) => question.correct,
          ),
          playerIds: players.map((player) => player.id),
          answers: loaded.answers.map((answer) => ({
            playerId: answer.player_id,
            questionNumber: answer.question_number,
            option: answer.option,
            elapsedMs: answer.elapsed_ms,
          })),
          voidedQuestions: voided,
        });
  const playersById = new Map(players.map((player) => [player.id, player]));

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-8 p-10">
      <header className="flex items-end justify-between gap-6">
        <h1 className="text-6xl font-black">Results</h1>
        <p className="text-xl opacity-70">
          {SCORING_LABELS[quiz.scoring_mode]} · {quiz.question_count} questions
          {counted < quiz.question_count &&
            ` (${quiz.question_count - counted} voided)`}
        </p>
      </header>

      {ranked === null ? (
        <p className="text-xl">Could not load the answers.</p>
      ) : (
        <ol className="flex flex-col gap-3">
          {ranked.map((result) => {
            const player = playersById.get(result.playerId);
            return player ? (
              <ResultRow
                key={result.playerId}
                result={result}
                player={player}
                quiz={quiz}
                counted={counted}
              />
            ) : null;
          })}
        </ol>
      )}

      <p className="mt-auto text-center text-xl opacity-70">
        Join the next quiz at <strong>{window.location.host}/play</strong> with
        code <strong className="font-mono">{room.code}</strong>. The host starts
        it from their phone.
      </p>
    </main>
  );
}

function ResultRow({
  result,
  player,
  quiz,
  counted,
}: {
  result: PlayerResult;
  player: Player;
  quiz: Quiz;
  /** Questions that count (not voided). */
  counted: number;
}) {
  const winner = result.place === 1;
  return (
    <li
      className={`flex items-center gap-6 rounded-2xl px-6 py-4 text-2xl ${
        winner ? "bg-violet-600 text-white" : "bg-foreground/5"
      }`}
    >
      <span className="w-12 text-right text-4xl font-black tabular-nums">
        {result.place}
      </span>
      <PlayerAvatar avatar={player.avatar} className="text-5xl" />
      <span className="flex-1 truncate font-bold">{player.nickname}</span>
      <span className="tabular-nums">
        {result.correctCount}/{counted} correct
      </span>
      <span className="w-40 text-right font-bold tabular-nums">
        {quiz.scoring_mode === "speed"
          ? `${result.points.toLocaleString("en")} pts`
          : formatSeconds(result.correctTimeMs)}
      </span>
    </li>
  );
}
