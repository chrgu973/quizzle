"use client";

import { useEffect, useState } from "react";
import { isValidRoomCode } from "@/lib/game/room";
import { getRoom, subscribeToRoom, type RoomState } from "./lobby";

export type LiveRoom = RoomState | "loading" | "not_found" | "error";

/** The room with this code, kept up to date live (for example its phase). */
export function useLiveRoom(code: string): LiveRoom {
  const [loaded, setLoaded] = useState<LiveRoom>("loading");

  useEffect(() => {
    if (!isValidRoomCode(code)) return;
    let active = true;
    let unsubscribe = () => {};

    function fail(error: unknown) {
      console.error("Could not load the room", error);
      if (active) setLoaded("error");
    }

    // A phone that slept or was in the background may have missed changes
    // while its live connection was down. Catch up when it is back.
    function catchUp() {
      if (document.visibilityState !== "visible") return;
      // On failure, keep what is shown: the live connection retries by itself.
      getRoom(code).then(
        (latest) => {
          if (active && latest) setLoaded(latest);
        },
        (error: unknown) => console.error("Could not catch up", error),
      );
    }
    document.addEventListener("visibilitychange", catchUp);

    getRoom(code).then((room) => {
      if (!active) return;
      if (!room) {
        setLoaded("not_found");
        return;
      }
      setLoaded(room);

      // Subscribe, then load the room again, so no change in between is
      // missed. This also runs again after a reconnect.
      unsubscribe = subscribeToRoom(
        room,
        (changed) => {
          if (active) setLoaded(changed);
        },
        {
          onSubscribed: () => {
            getRoom(code).then((latest) => {
              if (active && latest) setLoaded(latest);
            }, fail);
          },
        },
      );
    }, fail);

    return () => {
      active = false;
      document.removeEventListener("visibilitychange", catchUp);
      unsubscribe();
    };
  }, [code]);

  return isValidRoomCode(code) ? loaded : "not_found";
}
