import type { ReactNode } from "react";
import type { Player } from "@/lib/supabase/lobby";
import { PlayerAvatar } from "./player-avatar";

/** A player on the shared screen: avatar, nickname and an optional badge. */
export function PlayerCard({
  player,
  badge,
  className = "bg-foreground/5",
}: {
  player: Player;
  badge?: ReactNode;
  className?: string;
}) {
  return (
    <li
      className={`flex flex-col items-center gap-2 rounded-2xl p-4 ${className}`}
    >
      <PlayerAvatar avatar={player.avatar} className="text-6xl" />
      <span className="max-w-full truncate text-xl font-semibold">
        {player.nickname}
      </span>
      {badge}
    </li>
  );
}
