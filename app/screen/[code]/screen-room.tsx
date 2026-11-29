"use client";

import { use, useState } from "react";
import { browser } from "react-dom";
import { CenteredMessage } from "@/components/centered-message";
import { normalizeRoomCode } from "@/lib/game/room";
import { loadScreenToken } from "@/lib/supabase/lobby";
import { useLiveRoom } from "@/lib/supabase/use-live-room";
import { useRoomPlayers } from "@/lib/supabase/use-room-players";
import { LobbyView } from "./lobby";
import { CountdownView, QuestionView, RevealView } from "./question-views";
import { useGameClock } from "./use-game-clock";

// The shared screen for one room. Shows the view for the room's phase and,
// in the tab that created the room, runs the game clock.
export function ScreenRoom({ params }: { params: Promise<{ code: string }> }) {
  const code = normalizeRoomCode(use(params).code);
  use(browser("Uses this page's own address and the saved screen token."));

  const [screenToken] = useState(() => loadScreenToken(code));
  const room = useLiveRoom(code);
  const roomState = typeof room === "object" ? room : null;
  const { players, status } = useRoomPlayers(roomState);
  useGameClock(roomState, screenToken);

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

  // A new key for each quiz restarts the timers in the views.
  const key = `${room.phase}-${room.quiz_number}`;

  switch (room.phase) {
    case "lobby":
      return (
        <LobbyView
          room={room}
          players={players}
          playersLoaded={status === "live"}
          runsClock={screenToken !== null}
        />
      );
    case "countdown":
      return <CountdownView key={key} />;
    case "question":
      return <QuestionView key={key} />;
    case "reveal":
      return <RevealView key={key} room={room} players={players} />;
  }
}
