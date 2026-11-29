"use client";

import { use, useState, type ReactNode } from "react";
import { browser } from "react-dom";
import { CenteredMessage } from "@/components/centered-message";
import { getQuestion } from "@/lib/game/questions";
import { normalizeRoomCode } from "@/lib/game/room";
import type { Quiz } from "@/lib/supabase/game";
import { loadScreenToken, type Player } from "@/lib/supabase/lobby";
import { useLiveRoom } from "@/lib/supabase/use-live-room";
import { useQuiz } from "@/lib/supabase/use-quiz";
import { useRoomPlayers } from "@/lib/supabase/use-room-players";
import { LobbyView } from "./lobby";
import { CountdownView, QuestionView, RevealView } from "./question-views";
import { ResultsView } from "./results-view";
import { useGameClock } from "./use-game-clock";

/** The players who take part in a quiz: everyone who joined before it began. */
function playersInQuiz(players: Player[], quiz: Quiz): Player[] {
  const startedAt = Date.parse(quiz.started_at);
  return players.filter((player) => Date.parse(player.joined_at) <= startedAt);
}

// The shared screen for one room. Shows the view for the room's phase and,
// in the tab that created the room, runs the game clock.
export function ScreenRoom({ params }: { params: Promise<{ code: string }> }) {
  const code = normalizeRoomCode(use(params).code);
  use(browser("Uses this page's own address and the saved screen token."));

  const [screenToken] = useState(() => loadScreenToken(code));
  const room = useLiveRoom(code);
  const roomState = typeof room === "object" ? room : null;
  const { players, status } = useRoomPlayers(roomState);
  const quiz = useQuiz(roomState?.id ?? null, roomState?.quiz_number ?? 0);
  useGameClock(roomState, quiz, screenToken);

  if (room === "not_found") {
    return <CenteredMessage title="Room not found" />;
  }
  if (room === "error" || status === "error") {
    return (
      <CenteredMessage title="Connection lost">
        Check the internet connection and reload the page.
      </CenteredMessage>
    );
  }
  if (room === "loading") {
    return <CenteredMessage title="Quizzle">Loading…</CenteredMessage>;
  }

  if (room.phase === "lobby") {
    return (
      <LobbyView
        room={room}
        players={players}
        playersLoaded={status === "live"}
        runsClock={screenToken !== null}
      />
    );
  }

  if (!quiz) {
    return <CenteredMessage title="Quizzle">Loading…</CenteredMessage>;
  }

  const question = getQuestion(room.question_number);
  if (!question) {
    return <CenteredMessage title="This question is missing" />;
  }

  // A new key for each phase of each question restarts the views' timers.
  const key = `${room.quiz_number}-${room.question_number}-${room.phase}`;
  const progress = {
    number: room.question_number + 1,
    count: quiz.question_count,
  };

  if (room.phase === "results") {
    return (
      <ResultsView
        key={key}
        room={room}
        quiz={quiz}
        players={playersInQuiz(players, quiz)}
      />
    );
  }

  // While paused, the views stay in place (so their timers stand still
  // instead of starting over) under a cover that hides the question.
  const paused = room.paused_at !== null;
  let view: ReactNode;
  switch (room.phase) {
    case "countdown":
      view = <CountdownView key={key} progress={progress} paused={paused} />;
      break;
    case "question":
      view = (
        <QuestionView
          key={key}
          question={question}
          progress={progress}
          answerSeconds={quiz.answer_seconds}
          paused={paused}
        />
      );
      break;
    case "reveal":
      view = (
        <RevealView
          key={key}
          room={room}
          question={question}
          progress={progress}
          players={playersInQuiz(players, quiz)}
        />
      );
      break;
  }

  return (
    <>
      {view}
      {paused && <PausedCover />}
    </>
  );
}

function PausedCover() {
  return (
    <div className="fixed inset-0 flex flex-col items-center justify-center gap-4 bg-background">
      <p className="text-8xl font-black">Paused</p>
      <p className="text-2xl opacity-70">The host will continue soon.</p>
    </div>
  );
}
