"use client";

import { useEffect } from "react";
import {
  ANSWER_SECONDS,
  COUNTDOWN_SECONDS,
  REVEAL_SECONDS,
} from "@/lib/game/timing";
import { finishQuiz, openQuestion, revealQuestion } from "@/lib/supabase/game";
import type { RoomState } from "@/lib/supabase/lobby";

/**
 * The shared screen runs the game clock: after each phase has lasted long
 * enough, it moves the room on to the next one. Only the tab that holds the
 * screen token does this; without it, the screen only watches.
 */
export function useGameClock(
  room: RoomState | null,
  screenToken: string | null,
): void {
  const phase = room?.phase;
  const quizNumber = room?.quiz_number;

  useEffect(() => {
    if (!screenToken || !phase || phase === "lobby") return;

    const steps = {
      countdown: {
        seconds: COUNTDOWN_SECONDS,
        next: () => openQuestion(screenToken, ANSWER_SECONDS),
      },
      question: {
        seconds: ANSWER_SECONDS,
        next: () => revealQuestion(screenToken),
      },
      reveal: {
        seconds: REVEAL_SECONDS,
        next: () => finishQuiz(screenToken),
      },
    };
    const step = steps[phase];

    let active = true;
    let timer: ReturnType<typeof setTimeout>;

    function moveOn() {
      step.next().catch((error: unknown) => {
        // Try again shortly, for example after a short network problem.
        console.error(`Could not move on from "${phase}"`, error);
        if (active) timer = setTimeout(moveOn, 1000);
      });
    }

    timer = setTimeout(moveOn, step.seconds * 1000);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [phase, quizNumber, screenToken]);
}
