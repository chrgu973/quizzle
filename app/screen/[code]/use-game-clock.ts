"use client";

import { useEffect, useRef } from "react";
import { COUNTDOWN_SECONDS, REVEAL_SECONDS } from "@/lib/game/timing";
import {
  nextQuestion,
  openQuestion,
  revealQuestion,
  type Quiz,
} from "@/lib/supabase/game";
import type { RoomState } from "@/lib/supabase/lobby";

/**
 * The shared screen runs the game clock: after each phase has lasted long
 * enough, it moves the room on to the next one. While the host has paused
 * the game the clock stands still, and on resume it goes on with the time
 * that was left. Only the tab that holds the screen token does this;
 * without it, the screen only watches.
 */
export function useGameClock(
  room: RoomState | null,
  quiz: Quiz | null,
  screenToken: string | null,
): void {
  const phase = room?.phase;
  const paused = room?.paused_at != null;
  // One phase of one question, for example "1-3-question".
  const phaseKey = room
    ? `${room.quiz_number}-${room.question_number}-${room.phase}`
    : null;
  // The answer time of the current quiz, once its settings are loaded.
  const answerSeconds =
    quiz && quiz.quiz_number === room?.quiz_number ? quiz.answer_seconds : null;

  // How long the current phase has already run, not counting pauses.
  const ran = useRef({ phaseKey: "", ms: 0 });

  useEffect(() => {
    if (!screenToken || !phase || !phaseKey) return;
    if (phase === "lobby" || phase === "results") return;
    if (phase === "question" && answerSeconds === null) return;

    if (ran.current.phaseKey !== phaseKey) {
      ran.current = { phaseKey, ms: 0 };
    }
    if (paused) return;

    const steps = {
      countdown: {
        seconds: COUNTDOWN_SECONDS,
        next: () => openQuestion(screenToken),
      },
      question: {
        seconds: answerSeconds ?? 0,
        next: () => revealQuestion(screenToken),
      },
      reveal: {
        seconds: REVEAL_SECONDS,
        next: () => nextQuestion(screenToken),
      },
    };
    const step = steps[phase];

    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const runningSince = Date.now();
    const progress = ran.current;

    function moveOn() {
      step.next().then(
        (movedOn) => {
          // false: the database refused, for example because a pause came
          // in at the same moment. The room update for it is on its way;
          // until then, try again shortly.
          if (!movedOn && active) timer = setTimeout(moveOn, 1000);
        },
        (error: unknown) => {
          // Try again shortly, for example after a short network problem.
          console.error(`Could not move on from "${phase}"`, error);
          if (active) timer = setTimeout(moveOn, 1000);
        },
      );
    }

    timer = setTimeout(moveOn, Math.max(0, step.seconds * 1000 - progress.ms));
    return () => {
      active = false;
      clearTimeout(timer);
      progress.ms += Date.now() - runningSince;
    };
  }, [phase, phaseKey, paused, answerSeconds, screenToken]);
}
