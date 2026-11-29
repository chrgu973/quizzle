import { Suspense } from "react";
import { CenteredMessage } from "@/components/centered-message";
import { StartScreen } from "./start-screen";

// The shared screen (TV or laptop) starts here.
export default function Home() {
  return (
    <Suspense
      fallback={<CenteredMessage title="Quizzle">Starting…</CenteredMessage>}
    >
      <StartScreen />
    </Suspense>
  );
}
