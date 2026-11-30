"use client";

import { useEffect, useState } from "react";
import { findAwards } from "@/lib/game/awards";
import { rankGameNight } from "@/lib/game/game-night";
import { countedQuestions, rankPlayers } from "@/lib/game/scoring";
import { getGameNight, type Quiz } from "@/lib/supabase/game";
import type { Player, RoomState } from "@/lib/supabase/lobby";
import { quizInputs } from "./game-night-data";
import { AwardsPanel, GameNightPanel, QuizLeaderboard } from "./results-panels";

/** How long each panel stays on screen before the next one. */
const PANEL_SECONDS = 10;

// The shared screen after the last question. It rotates between this quiz's
// results, its awards and (from the second quiz on) the game night
// leaderboard. Joining is open again, and the host can start the next quiz.
export function ResultsView({
  room,
  quiz,
  players,
}: {
  room: RoomState;
  quiz: Quiz;
  /** Everyone in the room. */
  players: Player[];
}) {
  const [gameNight, setGameNight] = useState<
    Awaited<ReturnType<typeof getGameNight>> | "loading" | "error"
  >("loading");
  const [panelIndex, setPanelIndex] = useState(0);

  useEffect(() => {
    let active = true;
    getGameNight(room.id).then(
      (loaded) => {
        if (active) setGameNight(loaded);
      },
      (error: unknown) => {
        console.error("Could not load the results", error);
        if (active) setGameNight("error");
      },
    );
    return () => {
      active = false;
    };
  }, [room.id, quiz.quiz_number]);

  useEffect(() => {
    const timer = setInterval(
      () => setPanelIndex((index) => index + 1),
      PANEL_SECONDS * 1000,
    );
    return () => clearInterval(timer);
  }, []);

  if (gameNight === "loading") {
    return <main className="flex-1" />;
  }

  const playersById = new Map(players.map((player) => [player.id, player]));
  const quizzes = gameNight === "error" ? [] : quizInputs(gameNight, players);
  const current = quizzes.find(
    (input) => input.quiz.quiz_number === quiz.quiz_number,
  );

  const panels = [];
  if (current) {
    panels.push(
      <QuizLeaderboard
        key="results"
        quiz={quiz}
        ranked={rankPlayers(current)}
        counted={countedQuestions(
          quiz.question_count,
          current.voidedQuestions ?? [],
        )}
        playersById={playersById}
      />,
    );
    const awards = findAwards(current);
    if (awards.length > 0) {
      panels.push(
        <AwardsPanel
          key="awards"
          awards={awards}
          playersById={playersById}
          questionText={(number) =>
            gameNight === "error"
              ? undefined
              : gameNight.questions.find(
                  (question) =>
                    question.quiz_number === quiz.quiz_number &&
                    question.question_number === number,
                )?.text
          }
        />,
      );
    }
  }
  if (quizzes.length >= 2) {
    panels.push(
      <GameNightPanel
        key="game-night"
        ranked={rankGameNight(quizzes)}
        quizCount={quizzes.length}
        playersById={playersById}
      />,
    );
  }

  const shown = panels.length > 0 ? panelIndex % panels.length : 0;

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-8 p-10">
      {panels.length === 0 ? (
        <p className="text-xl">Could not load the results.</p>
      ) : (
        panels[shown]
      )}

      {panels.length > 1 && (
        <div className="flex justify-center gap-2" aria-hidden="true">
          {panels.map((panel, index) => (
            <span
              key={panel.key}
              className={`size-3 rounded-full ${
                index === shown ? "bg-violet-600" : "bg-foreground/20"
              }`}
            />
          ))}
        </div>
      )}

      <p className="mt-auto text-center text-xl opacity-70">
        Join the next quiz at <strong>{window.location.host}/play</strong> with
        code <strong className="font-mono">{room.code}</strong>. The host starts
        it from their phone.
      </p>
    </main>
  );
}
