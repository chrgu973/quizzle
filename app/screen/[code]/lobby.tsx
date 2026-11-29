"use client";

import { use, useEffect, useState } from "react";
import { browser } from "react-dom";
import { CenteredMessage } from "@/components/centered-message";
import { PlayerAvatar } from "@/components/player-avatar";
import { QrCode } from "@/components/qr-code";
import { isValidRoomCode, normalizeRoomCode } from "@/lib/game/room";
import { getRoom, type Room } from "@/lib/supabase/lobby";
import { useRoomPlayers } from "@/lib/supabase/use-room-players";

type RoomState = Room | "loading" | "not_found" | "error";

// The shared screen while players join: room code, QR code and a live list
// of players.
export function Lobby({ params }: { params: Promise<{ code: string }> }) {
  const code = normalizeRoomCode(use(params).code);
  use(browser("The QR code contains this page's own address."));

  const [loaded, setLoaded] = useState<RoomState>("loading");
  const room: RoomState = isValidRoomCode(code) ? loaded : "not_found";

  useEffect(() => {
    if (!isValidRoomCode(code)) return;
    let active = true;
    getRoom(code).then(
      (found) => {
        if (active) setLoaded(found ?? "not_found");
      },
      (error: unknown) => {
        console.error("Could not load the room", error);
        if (active) setLoaded("error");
      },
    );
    return () => {
      active = false;
    };
  }, [code]);

  const { players, status } = useRoomPlayers(
    typeof room === "object" ? room : null,
  );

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

  const joinUrl = `${window.location.origin}/play/${room.code}`;

  return (
    <main className="flex flex-1 flex-col gap-12 p-10 lg:flex-row lg:items-start">
      <section className="flex flex-col items-center gap-6 text-center lg:w-96">
        <p className="text-2xl">
          Join at <strong>{window.location.host}/play</strong>
        </p>
        <p className="font-mono text-8xl font-black tracking-widest">
          {room.code}
        </p>
        <QrCode value={joinUrl} size={240} />
      </section>

      <section className="flex flex-1 flex-col gap-6">
        <h2 className="text-3xl font-bold">
          Players{" "}
          <span className="opacity-60">
            {status === "live" ? players.length : "…"}
          </span>
        </h2>
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-4">
          {players.map((player) => (
            <li
              key={player.id}
              className="flex flex-col items-center gap-2 rounded-2xl bg-foreground/5 p-4"
            >
              <PlayerAvatar avatar={player.avatar} className="text-6xl" />
              <span className="max-w-full truncate text-xl font-semibold">
                {player.nickname}
              </span>
              {player.is_host && (
                <span className="rounded-full bg-violet-600 px-3 py-0.5 text-sm font-semibold text-white">
                  Host
                </span>
              )}
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
