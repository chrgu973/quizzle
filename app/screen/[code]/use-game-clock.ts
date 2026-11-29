"use client";

import { useEffect } from "react";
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
 * enough, it moves the room on to the next one. Only the tab that holds the
 * screen token does this; without it, the screen only watches.
 */
export function useGameClock(
  room: RoomState | null,
  quiz: Quiz | null,
  screenToken: string | null,
): void {
  const phase = room?.phase;
  const quizNumber = room?.quiz_number;
  const questionNumber = room?.question_number;
  // The answer time of the current quiz, once its settings are loaded.
  const answerSeconds =
    quiz && quiz.quiz_number === quizNumber ? quiz.answer_seconds : null;

  useEffect(() => {
    if (!screenToken || !phase) return;
    if (phase === "lobby" || phase === "results") return;
    if (phase === "question" && answerSeconds === null) return;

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
  }, [phase, quizNumber, questionNumber, answerSeconds, screenToken]);
}
