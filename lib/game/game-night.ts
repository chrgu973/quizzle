import {
  countedQuestions,
  rankPlayers,
  type QuizResultsInput,
} from "./scoring";

// Game night: all quizzes played in one room, with a combined leaderboard
// (see "Scoring" in docs/SPEC.md).

/** Placement points per quiz for places 1–8. Lower places get 0. */
export const PLACEMENT_POINTS = [10, 8, 6, 5, 4, 3, 2, 1] as const;

/** Points for a place in one quiz. Tied players share a place and its points. */
export function placementPoints(place: number): number {
  return PLACEMENT_POINTS[place - 1] ?? 0;
}

export type GameNightResult = {
  playerId: string;
  /** 1 for the leader. Players with the same points share the place. */
  place: number;
  /** Placement points from all quizzes. */
  points: number;
  /** Correct answers in all quizzes. */
  correctCount: number;
  /**
   * Questions in the quizzes the player took part in, without voided ones.
   * correctCount / questionCount is the player's share of correct answers.
   */
  questionCount: number;
  quizzesPlayed: number;
  /**
   * The player's place in each quiz, in quiz order, or null for a quiz they
   * did not take part in. Shows where the points come from.
   */
  quizPlaces: (number | null)[];
};

/** Ranks all players of a game night, best first. */
export function rankGameNight(
  quizzes: readonly QuizResultsInput[],
): GameNightResult[] {
  const totals = new Map<string, Omit<GameNightResult, "place">>();

  quizzes.forEach((quiz, quizIndex) => {
    const questions = countedQuestions(
      quiz.correctOptions.length,
      quiz.voidedQuestions ?? [],
    );
    for (const result of rankPlayers(quiz)) {
      const total = totals.get(result.playerId) ?? {
        playerId: result.playerId,
        points: 0,
        correctCount: 0,
        questionCount: 0,
        quizzesPlayed: 0,
        quizPlaces: quizzes.map(() => null),
      };
      total.points += placementPoints(result.place);
      total.correctCount += result.correctCount;
      total.questionCount += questions;
      total.quizzesPlayed += 1;
      total.quizPlaces[quizIndex] = result.place;
      totals.set(result.playerId, total);
    }
  });

  // sort() keeps the order players first appeared in for those who are tied.
  const sorted = [...totals.values()].sort((a, b) => b.points - a.points);
  const ranked: GameNightResult[] = [];
  sorted.forEach((total, index) => {
    const previous = ranked[index - 1];
    const tied = previous !== undefined && previous.points === total.points;
    ranked.push({ ...total, place: tied ? previous.place : index + 1 });
  });
  return ranked;
}
