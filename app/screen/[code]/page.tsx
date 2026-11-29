import { Suspense } from "react";
import { CenteredMessage } from "@/components/centered-message";
import { ScreenRoom } from "./screen-room";

// The shared screen for a room: lobby, then the quiz.
export default function ScreenPage({ params }: PageProps<"/screen/[code]">) {
  return (
    <Suspense
      fallback={<CenteredMessage title="Quizzle">Loading…</CenteredMessage>}
    >
      <ScreenRoom params={params} />
    </Suspense>
  );
}
