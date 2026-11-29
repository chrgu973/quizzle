import { PlayerCard } from "@/components/player-card";
import { QrCode } from "@/components/qr-code";
import type { Player, Room } from "@/lib/supabase/lobby";

// The shared screen while players join: room code, QR code and the players.
export function LobbyView({
  room,
  players,
  playersLoaded,
  runsClock,
}: {
  room: Room;
  players: Player[];
  playersLoaded: boolean;
  runsClock: boolean;
}) {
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
        <p className="text-lg opacity-70">
          The host starts the quiz from their phone.
        </p>
        {!runsClock && (
          <p className="rounded-xl bg-amber-500/15 p-3 text-sm">
            This tab only watches. The quiz runs in the tab that created the
            room.
          </p>
        )}
      </section>

      <section className="flex flex-1 flex-col gap-6">
        <h2 className="text-3xl font-bold">
          Players{" "}
          <span className="opacity-60">
            {playersLoaded ? players.length : "…"}
          </span>
        </h2>
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-4">
          {players.map((player) => (
            <PlayerCard
              key={player.id}
              player={player}
              badge={
                player.is_host && (
                  <span className="rounded-full bg-violet-600 px-3 py-0.5 text-sm font-semibold text-white">
                    Host
                  </span>
                )
              }
            />
          ))}
        </ul>
      </section>
    </main>
  );
}
