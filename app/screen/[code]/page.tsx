import { Suspense } from "react";
import { CenteredMessage } from "@/components/centered-message";
import { Lobby } from "./lobby";

// The shared screen during a game. In step 1 this is the lobby.
export default function ScreenPage({ params }: PageProps<"/screen/[code]">) {
  return (
    <Suspense
      fallback={<CenteredMessage title="Quizzle">Loading…</CenteredMessage>}
    >
      <Lobby params={params} />
    </Suspense>
  );
}
