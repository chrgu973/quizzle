import { Suspense } from "react";
import { CenteredMessage } from "@/components/centered-message";
import { StartScreen } from "../start-screen";

// The shared screen (TV or laptop) for hosting a multiplayer game.
export default function HostPage() {
  return (
    <Suspense
      fallback={<CenteredMessage title="Quizzle">Starting…</CenteredMessage>}
    >
      <StartScreen />
    </Suspense>
  );
}
