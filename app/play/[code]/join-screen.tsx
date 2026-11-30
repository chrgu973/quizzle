"use client";

import { use, useEffect, useState, type FormEvent } from "react";
import { browser } from "react-dom";
import { CenteredMessage } from "@/components/centered-message";
import { PlayerAvatar } from "@/components/player-avatar";
import { AVATARS } from "@/lib/game/avatars";
import {
  NICKNAME_MAX_LENGTH,
  isValidNickname,
  normalizeNickname,
  normalizeRoomCode,
} from "@/lib/game/room";
import {
  getPlayers,
  joinRoom,
  loadSavedPlayer,
  savePlayer,
  type JoinError,
  type Player,
} from "@/lib/supabase/lobby";
import { useLiveRoom } from "@/lib/supabase/use-live-room";
import { PlayerGame } from "./player-game";

const ERROR_TEXT: Record<JoinError, string> = {
  room_not_found: "This room doesn't exist.",
  joining_closed: "Joining is closed while a quiz is running.",
  invalid_nickname: `Pick a nickname of 1–${NICKNAME_MAX_LENGTH} characters.`,
  invalid_avatar: "Pick an avatar.",
  invalid_host_token:
    "This host link doesn't work. You can join as a player instead.",
  host_taken:
    "Someone else is already the host. You can join as a player instead.",
  nickname_taken: "That nickname is taken. Pick another one.",
  unknown: "Something went wrong. Try again.",
};

// The "Scan to host" QR code links here with #host=<token> at the end. The
// token is after "#", so it is never sent to the server in the address.
function readHostToken(): string | null {
  const token = new URLSearchParams(window.location.hash.slice(1)).get("host");
  const looksValid =
    token !== null &&
    /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(token);
  return looksValid ? token : null;
}

// A phone joining a room: nickname and avatar, then the game. A phone that
// joined before (for example before a reload or a lost connection) comes back
// as the same player, also while a quiz is running.
export function JoinScreen({ params }: { params: Promise<{ code: string }> }) {
  const code = normalizeRoomCode(use(params).code);
  use(browser("Reads the host link and the saved player."));

  const [hostToken, setHostToken] = useState(readHostToken);
  const room = useLiveRoom(code);

  const [nickname, setNickname] = useState("");
  const [avatar, setAvatar] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [joined, setJoined] = useState<{
    player: Player;
    playerToken: string;
  } | null>(null);

  // The player this phone joined as before, if it is in this room.
  const [saved, setSaved] = useState(() => loadSavedPlayer(code));
  const roomId = typeof room === "object" ? room.id : null;
  const savedHere = saved && saved.roomId === roomId ? saved : null;
  const savedPlayerId = savedHere?.playerId;
  const [found, setFound] = useState<{
    playerId: string;
    player: Player | null;
  } | null>(null);

  useEffect(() => {
    if (!roomId || !savedPlayerId) return;
    let active = true;
    getPlayers(roomId).then(
      (players) => {
        if (!active) return;
        const player = players.find((p) => p.id === savedPlayerId) ?? null;
        setFound({ playerId: savedPlayerId, player });
      },
      (error: unknown) => {
        console.error("Could not look up the saved player", error);
        if (active) setFound({ playerId: savedPlayerId, player: null });
      },
    );
    return () => {
      active = false;
    };
  }, [roomId, savedPlayerId]);

  const checkingSaved = savedHere !== null && found?.playerId !== savedPlayerId;
  const savedPlayer =
    savedHere && found?.playerId === savedPlayerId
      ? (found?.player ?? null)
      : null;
  // A reload in the same browser tab rejoins without asking.
  const current =
    joined ??
    (savedHere?.sameTab && savedPlayer
      ? { player: savedPlayer, playerToken: savedHere.playerToken }
      : null);

  function continueAsSaved() {
    if (!savedHere || !savedPlayer) return;
    savePlayer(code, savedHere);
    setJoined({ player: savedPlayer, playerToken: savedHere.playerToken });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = normalizeNickname(nickname);
    if (!isValidNickname(name)) {
      setError(ERROR_TEXT.invalid_nickname);
      return;
    }
    if (avatar === null) {
      setError(ERROR_TEXT.invalid_avatar);
      return;
    }

    setSubmitting(true);
    setError(null);
    const result = await joinRoom({ code, nickname: name, avatar, hostToken });
    setSubmitting(false);

    if (result.ok) {
      savePlayer(code, {
        roomId: result.player.room_id,
        playerId: result.player.id,
        playerToken: result.playerToken,
      });
      setJoined({ player: result.player, playerToken: result.playerToken });
      return;
    }
    if (
      result.error === "host_taken" ||
      result.error === "invalid_host_token"
    ) {
      setHostToken(null);
    }
    setError(ERROR_TEXT[result.error]);
  }

  if (room === "loading" || (checkingSaved && !current)) {
    return <CenteredMessage title="Quizzle">Loading…</CenteredMessage>;
  }
  if (room === "not_found") {
    return (
      <CenteredMessage title="Room not found">
        Check the code on the big screen.
      </CenteredMessage>
    );
  }
  if (room === "error") {
    return (
      <CenteredMessage title="Connection problem">
        Check the internet connection and reload the page.
      </CenteredMessage>
    );
  }

  if (current) {
    return (
      <PlayerGame
        room={room}
        player={current.player}
        playerToken={current.playerToken}
      />
    );
  }

  // This phone joined before, in another tab or before the tab was closed.
  if (savedPlayer) {
    return (
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center gap-6 p-6 text-center">
        <p className="text-sm uppercase tracking-widest opacity-60">
          Room {code}
        </p>
        <h1 className="text-3xl font-bold">Welcome back!</h1>
        <PlayerAvatar avatar={savedPlayer.avatar} className="text-7xl" />
        <button
          type="button"
          onClick={continueAsSaved}
          className="w-full rounded-xl bg-violet-600 py-4 text-xl font-bold text-white"
        >
          Continue as {savedPlayer.nickname}
        </button>
        <button
          type="button"
          onClick={() => setSaved(null)}
          className="underline opacity-70"
        >
          Join as someone else
        </button>
      </main>
    );
  }

  if (!room.joining_open) {
    return (
      <CenteredMessage title="Joining is closed">
        A quiz is running. You can join when it ends.
      </CenteredMessage>
    );
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6 p-6">
      <header className="text-center">
        <p className="text-sm uppercase tracking-widest opacity-60">
          Room {code}
        </p>
        <h1 className="text-3xl font-bold">
          {hostToken ? "You're the host" : "Join the quiz"}
        </h1>
      </header>

      <form onSubmit={handleSubmit} className="flex flex-col gap-6">
        <label className="flex flex-col gap-2">
          <span className="font-semibold">Nickname</span>
          <input
            value={nickname}
            onChange={(event) => setNickname(event.target.value)}
            maxLength={NICKNAME_MAX_LENGTH}
            autoComplete="nickname"
            enterKeyHint="done"
            required
            className="rounded-xl border border-foreground/20 bg-transparent px-4 py-3 text-xl"
          />
        </label>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 font-semibold">Avatar</legend>
          <div className="grid grid-cols-4 gap-2">
            {AVATARS.map((option, index) => (
              <button
                key={option.name}
                type="button"
                aria-label={option.name}
                aria-pressed={avatar === index}
                onClick={() => setAvatar(index)}
                className={`flex aspect-square items-center justify-center rounded-xl text-4xl ${
                  avatar === index
                    ? "bg-violet-600 ring-4 ring-violet-300"
                    : "bg-foreground/5"
                }`}
              >
                {option.emoji}
              </button>
            ))}
          </div>
        </fieldset>

        {error && (
          <p role="alert" className="rounded-xl bg-red-500/15 p-3 text-center">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="rounded-xl bg-violet-600 py-4 text-xl font-bold text-white disabled:opacity-50"
        >
          {submitting ? "Joining…" : "Join"}
        </button>
      </form>
    </main>
  );
}
