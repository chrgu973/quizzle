"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useEffect, useRef, useState } from "react";
import { browser } from "react-dom";
import { CenteredMessage } from "@/components/centered-message";
import { QrCode } from "@/components/qr-code";
import { createRoom, saveScreenToken, type Room } from "@/lib/supabase/lobby";
import { useRoomPlayers } from "@/lib/supabase/use-room-players";

// The shared screen before anyone hosts: creates a room and shows the
// "Scan to host" QR code. When the host has joined, it moves on to the lobby.
export function StartScreen() {
  use(browser("The QR code contains this page's own address."));

  const router = useRouter();
  const [room, setRoom] = useState<(Room & { hostToken: string }) | null>(null);
  const [failed, setFailed] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    // React runs effects twice in development. Create only one room.
    if (started.current) return;
    started.current = true;
    createRoom().then(
      (created) => {
        // The lobby page needs it to run the game clock.
        saveScreenToken(created.code, created.screenToken);
        setRoom(created);
      },
      (error: unknown) => {
        console.error("Could not create a room", error);
        setFailed(true);
      },
    );
  }, []);

  const { players, status } = useRoomPlayers(room);
  const hostHasJoined = players.some((player) => player.is_host);

  useEffect(() => {
    if (room && hostHasJoined) router.replace(`/screen/${room.code}`);
  }, [room, hostHasJoined, router]);

  if (failed || status === "error") {
    return (
      <CenteredMessage title="Could not start a room">
        Check the internet connection and reload the page.
      </CenteredMessage>
    );
  }

  // Wait until the live connection works, so the screen notices the host.
  if (!room || status !== "live" || hostHasJoined) {
    return <CenteredMessage title="Quizzle">Starting…</CenteredMessage>;
  }

  const hostUrl = `${window.location.origin}/play/${room.code}#host=${room.hostToken}`;

  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-10 p-8 text-center">
      <h1 className="text-6xl font-black tracking-tight">Quizzle</h1>
      <QrCode value={hostUrl} size={280} />
      <div className="flex flex-col gap-2">
        <p className="text-4xl font-bold">Scan to host</p>
        <p className="text-xl opacity-70">
          Your phone becomes the remote control.
        </p>
      </div>
      <Link
        href="/"
        className="text-base font-medium opacity-70 underline-offset-4 hover:opacity-100 hover:underline"
      >
        ← Back to mode selection
      </Link>
    </main>
  );
}
