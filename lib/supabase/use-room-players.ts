"use client";

import { useEffect, useState } from "react";
import {
  getPlayers,
  subscribeToNewPlayers,
  type Player,
  type Room,
} from "./lobby";

export type RoomPlayersStatus = "connecting" | "live" | "error";

/**
 * The players in a room, kept up to date live. Pass null while the room is
 * not known yet.
 */
export function useRoomPlayers(room: Room | null): {
  players: Player[];
  status: RoomPlayersStatus;
} {
  const [players, setPlayers] = useState<Player[]>([]);
  const [status, setStatus] = useState<RoomPlayersStatus>("connecting");

  const roomId = room?.id;
  const roomCode = room?.code;

  useEffect(() => {
    if (!roomId || !roomCode) return;
    let active = true;

    function addPlayers(incoming: Player[]) {
      setPlayers((current) => {
        const byId = new Map(current.map((player) => [player.id, player]));
        for (const player of incoming) byId.set(player.id, player);
        // Oldest first. Date.parse, because the text format of the time can
        // differ between a normal read and a live update.
        return [...byId.values()].sort(
          (a, b) => Date.parse(a.joined_at) - Date.parse(b.joined_at),
        );
      });
    }

    // Subscribe first, then load who is already there, so nobody who joins
    // in between is missed.
    const unsubscribe = subscribeToNewPlayers(
      { id: roomId, code: roomCode },
      {
        onPlayer: (player) => addPlayers([player]),
        onSubscribed: () => {
          getPlayers(roomId).then(
            (existing) => {
              if (!active) return;
              addPlayers(existing);
              setStatus("live");
            },
            () => {
              if (active) setStatus("error");
            },
          );
        },
        onError: () => {
          if (active) setStatus("error");
        },
      },
    );

    return () => {
      active = false;
      unsubscribe();
    };
  }, [roomId, roomCode]);

  return { players, status };
}
