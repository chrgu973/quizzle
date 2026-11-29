"use client";

import { use, useState, type FormEvent } from "react";
import { browser } from "react-dom";
import { CenteredMessage } from "@/components/centered-message";
import { AVATARS } from "@/lib/game/avatars";
import {
  NICKNAME_MAX_LENGTH,
  isValidNickname,
  normalizeNickname,
  normalizeRoomCode,
} from "@/lib/game/room";
import { joinRoom, type JoinError, type Player } from "@/lib/supabase/lobby";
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

// A phone joining a room: nickname and avatar, then the game.
export function JoinScreen({ params }: { params: Promise<{ code: string }> }) {
  const code = normalizeRoomCode(use(params).code);
  use(browser("Reads the host link from the address bar."));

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

  if (room === "loading") {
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

  if (joined) {
    return (
      <PlayerGame
        room={room}
        player={joined.player}
        playerToken={joined.playerToken}
      />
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
