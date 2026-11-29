"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  ROOM_CODE_LENGTH,
  isValidRoomCode,
  normalizeRoomCode,
} from "@/lib/game/room";

// For players who type the room code instead of scanning the QR code.
export function CodeForm() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalized = normalizeRoomCode(code);
    if (!isValidRoomCode(normalized)) {
      setError(`The room code is ${ROOM_CODE_LENGTH} letters.`);
      return;
    }
    router.push(`/play/${normalized}`);
  }

  return (
    <form onSubmit={handleSubmit} className="flex w-full flex-col gap-4">
      <label className="flex flex-col gap-2">
        <span className="font-semibold">Room code</span>
        <input
          value={code}
          onChange={(event) => {
            setCode(event.target.value.toUpperCase());
            setError(null);
          }}
          maxLength={ROOM_CODE_LENGTH}
          autoCapitalize="characters"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          required
          className="rounded-xl border border-foreground/20 bg-transparent px-4 py-3 text-center font-mono text-4xl tracking-widest"
        />
      </label>
      {error && (
        <p role="alert" className="rounded-xl bg-red-500/15 p-3 text-center">
          {error}
        </p>
      )}
      <button
        type="submit"
        className="rounded-xl bg-violet-600 py-4 text-xl font-bold text-white"
      >
        Next
      </button>
    </form>
  );
}
