import { calculateSpeedPoints, type ScoringMode } from "./solo";

// Ranking the players of one quiz (see "Scoring" in docs/SPEC.md).
//
// Most correct: ranked by correct answers. Ties go to the lowest total time
//   on correct answers; players still tied share the place.
// Speed: 1,000 points for an instant correct answer, falling to 500 at the
//   time limit. Players with the same points share the place.
// No answer counts as wrong. A voided question counts for nobody.

export type { ScoringMode };

export type ScoredAnswer = {
  playerId: string;
  /** Which question of the quiz, counting from 0. */
  questionNumber: number;
  /** The option the player picked, 0–3. */
  option: number;
  /** Time from the question opening to the answer, by the database clock. */
  elapsedMs: number;
};

export type QuizResultsInput = {
  scoringMode: ScoringMode;
  answerSeconds: number;
  /** The correct option of each question, by question number. */
  correctOptions: readonly number[];
  /** Everyone who took part, also those who never answered. */
  playerIds: readonly string[];
  answers: readonly ScoredAnswer[];
  /** Question numbers the host voided. Answers to them are ignored. */
  voidedQuestions?: readonly number[];
};

export type PlayerResult = {
  playerId: string;
  /** 1 for the winner. Tied players share a place: 1, 1, 3, … */
  place: number;
  correctCount: number;
  /** Total time on correct answers. */
  correctTimeMs: number;
  /** Speed points. Also counted in Most correct mode, but not used there. */
  points: number;
};

/** Ranks the players of one quiz, best first. */
export function rankPlayers(input: QuizResultsInput): PlayerResult[] {
  const timeLimitMs = input.answerSeconds * 1000;
  const results = new Map<string, Omit<PlayerResult, "place">>();
  for (const playerId of input.playerIds) {
    results.set(playerId, {
      playerId,
      correctCount: 0,
      correctTimeMs: 0,
      points: 0,
    });
  }

  const voided = new Set(input.voidedQuestions);
  const counted = new Set<string>();
  for (const answer of input.answers) {
    if (voided.has(answer.questionNumber)) continue;
    const result = results.get(answer.playerId);
    const correctOption = input.correctOptions[answer.questionNumber];
    // Only one answer per player and question counts (the database also
    // makes sure of that).
    const key = `${answer.playerId}:${answer.questionNumber}`;
    if (!result || correctOption === undefined || counted.has(key)) continue;
    counted.add(key);

    if (answer.option === correctOption) {
      result.correctCount += 1;
      result.correctTimeMs += answer.elapsedMs;
      result.points += calculateSpeedPoints(
        true,
        answer.elapsedMs,
        timeLimitMs,
      );
    }
  }

  const compare =
    input.scoringMode === "speed"
      ? (a: Omit<PlayerResult, "place">, b: Omit<PlayerResult, "place">) =>
          b.points - a.points
      : (a: Omit<PlayerResult, "place">, b: Omit<PlayerResult, "place">) =>
          b.correctCount - a.correctCount || a.correctTimeMs - b.correctTimeMs;

  // sort() keeps the order of playerIds for players who are tied.
  const sorted = [...results.values()].sort(compare);

  const ranked: PlayerResult[] = [];
  sorted.forEach((result, index) => {
    const previous = ranked[index - 1];
    const tied = previous !== undefined && compare(previous, result) === 0;
    ranked.push({ ...result, place: tied ? previous.place : index + 1 });
  });
  return ranked;
}

/** How many questions of a quiz count: all except the voided ones. */
export function countedQuestions(
  questionCount: number,
  voidedQuestions: readonly number[],
): number {
  const voided = new Set(
    voidedQuestions.filter((number) => number >= 0 && number < questionCount),
  );
  return questionCount - voided.size;
}
