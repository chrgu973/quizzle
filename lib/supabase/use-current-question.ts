"use client";

import { useEffect, useState } from "react";
import type { Question } from "@/lib/game/questions";
import { getQuestions, type QuizQuestion } from "./game";
import type { RoomState } from "./lobby";

/**
 * The question that is on right now (during its countdown, the question and
 * the reveal), loaded from the database each time the phase changes. Its
 * correct option is known from the reveal on. Null while loading.
 */
export function useCurrentQuestion(room: RoomState | null): Question | null {
  const [loaded, setLoaded] = useState<QuizQuestion | null>(null);

  const roomId = room?.id;
  const quizNumber = room?.quiz_number ?? 0;
  const questionNumber = room?.question_number ?? 0;
  const phase = room?.phase;
  const onQuestion =
    phase === "countdown" || phase === "question" || phase === "reveal";

  useEffect(() => {
    if (!roomId || !onQuestion) return;
    let active = true;
    let retry: ReturnType<typeof setTimeout>;

    function load() {
      getQuestions(roomId as string, quizNumber).then(
        (questions) => {
          if (!active) return;
          const current = questions.find(
            (question) => question.question_number === questionNumber,
          );
          if (current) setLoaded(current);
          // Not visible yet (the room update came first): try again.
          else retry = setTimeout(load, 500);
        },
        (error: unknown) => {
          // Try again shortly, for example after a short network problem.
          console.error("Could not load the question", error);
          if (active) retry = setTimeout(load, 1000);
        },
      );
    }

    load();
    return () => {
      active = false;
      clearTimeout(retry);
    };
    // phase: load again at the reveal, to get the correct option.
  }, [roomId, quizNumber, questionNumber, phase, onQuestion]);

  const isCurrent =
    loaded !== null &&
    loaded.quiz_number === quizNumber &&
    loaded.question_number === questionNumber;
  // At the reveal, wait for the version with the correct option.
  if (!isCurrent || (phase === "reveal" && loaded.correct === null)) {
    return null;
  }
  return {
    text: loaded.text,
    options: loaded.options,
    correct: loaded.correct,
  };
}
