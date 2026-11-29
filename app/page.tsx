import Link from "next/link";

// Landing screen: choose between playing solo or hosting a multiplayer game.
export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col items-center justify-center gap-10 p-8 text-center">
      <header className="flex flex-col gap-3">
        <h1 className="text-6xl font-black tracking-tight">Quizzle</h1>
        <p className="text-xl opacity-70">Choose how you want to play.</p>
      </header>

      <div className="grid w-full gap-4 sm:grid-cols-2">
        <Link
          href="/solo"
          className="flex flex-col items-center gap-3 rounded-2xl bg-violet-600 p-8 text-white transition hover:bg-violet-700"
        >
          <span className="text-4xl" aria-hidden="true">
            🎯
          </span>
          <span className="text-2xl font-bold">Single player</span>
          <span className="text-sm text-white/85">
            Play a quiz solo right here in your browser.
          </span>
        </Link>

        <Link
          href="/host"
          className="flex flex-col items-center gap-3 rounded-2xl border border-foreground/15 bg-foreground/5 p-8 transition hover:bg-foreground/10"
        >
          <span className="text-4xl" aria-hidden="true">
            📺
          </span>
          <span className="text-2xl font-bold">Multiplayer</span>
          <span className="text-sm opacity-75">
            Host a live quiz on this screen for players on their phones.
          </span>
        </Link>
      </div>
    </main>
  );
}
