import { Suspense } from "react";
import { CenteredMessage } from "@/components/centered-message";
import { JoinScreen } from "./join-screen";

// Phones: join a room. Later steps add answering and host controls here.
export default function PlayPage({ params }: PageProps<"/play/[code]">) {
  return (
    <Suspense
      fallback={<CenteredMessage title="Quizzle">Loading…</CenteredMessage>}
    >
      <JoinScreen params={params} />
    </Suspense>
  );
}
