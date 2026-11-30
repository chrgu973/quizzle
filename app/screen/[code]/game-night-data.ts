import type { QuizResultsInput } from "@/lib/game/scoring";
import type { getGameNight, Quiz } from "@/lib/supabase/game";
import type { Player } from "@/lib/supabase/lobby";

// Turns rows from the database into the input of the pure functions in
// lib/game (scoring, awards, game night).

/** The players who take part in a quiz: everyone who joined before it began. */
export function playersInQuiz(players: Player[], quiz: Quiz): Player[] {
  const startedAt = Date.parse(quiz.started_at);
  return players.filter((player) => Date.parse(player.joined_at) <= startedAt);
}

/** One input per quiz in the game night, in the order they were played. */
export function quizInputs(
  gameNight: Awaited<ReturnType<typeof getGameNight>>,
  players: Player[],
): (QuizResultsInput & { quiz: Quiz })[] {
  return gameNight.quizzes.map((quiz) => ({
    quiz,
    scoringMode: quiz.scoring_mode,
    answerSeconds: quiz.answer_seconds,
    // -1 for a question without a known answer (a quiz from before step 4,
    // which used a hard-coded list): it counts as wrong for everyone.
    correctOptions: Array.from(
      { length: quiz.question_count },
      (_, number) =>
        gameNight.questions.find(
          (question) =>
            question.quiz_number === quiz.quiz_number &&
            question.question_number === number,
        )?.correct ?? -1,
    ),
    playerIds: playersInQuiz(players, quiz).map((player) => player.id),
    answers: gameNight.answers
      .filter((answer) => answer.quiz_number === quiz.quiz_number)
      .map((answer) => ({
        playerId: answer.player_id,
        questionNumber: answer.question_number,
        option: answer.option,
        elapsedMs: answer.elapsed_ms,
      })),
    voidedQuestions: gameNight.voided
      .filter((voided) => voided.quiz_number === quiz.quiz_number)
      .map((voided) => voided.question_number),
  }));
}
