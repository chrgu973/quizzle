"use client";

import { useEffect, useState } from "react";
import { getQuiz, type Quiz } from "./game";

/**
 * The settings of a room's current quiz (scoring mode, answer time, …).
 * Null before the first quiz and while loading.
 */
export function useQuiz(
  roomId: string | null,
  quizNumber: number,
): Quiz | null {
  const [quiz, setQuiz] = useState<Quiz | null>(null);

  useEffect(() => {
    if (!roomId || quizNumber === 0) return;
    let active = true;
    let retry: ReturnType<typeof setTimeout>;

    function load() {
      getQuiz(roomId as string, quizNumber).then(
        (loaded) => {
          if (active) setQuiz(loaded);
        },
        (error: unknown) => {
          // Try again shortly, for example after a short network problem.
          console.error("Could not load the quiz", error);
          if (active) retry = setTimeout(load, 1000);
        },
      );
    }

    load();
    return () => {
      active = false;
      clearTimeout(retry);
    };
  }, [roomId, quizNumber]);

  // An old quiz's settings are never returned for a newer quiz.
  return quiz?.quiz_number === quizNumber ? quiz : null;
}
