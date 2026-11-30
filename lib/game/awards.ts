import type { ScoredAnswer } from "./scoring";

// Awards shown on the shared screen after each quiz (see "Scoring" in
// docs/SPEC.md). Voided questions count for nobody, also here.

export type AwardsInput = {
  /** The correct option of each question, by question number. */
  correctOptions: readonly number[];
  /** Question numbers the host voided. */
  voidedQuestions?: readonly number[];
  /** Everyone who took part, also those who never answered. */
  playerIds: readonly string[];
  answers: readonly ScoredAnswer[];
};

export type Award =
  /** The quickest correct answer in the quiz. Tied players share it. */
  | {
      kind: "fastest";
      playerIds: string[];
      questionNumber: number;
      elapsedMs: number;
    }
  /** Most correct answers in a row (at least 2). Tied players share it. */
  | { kind: "streak"; playerIds: string[]; length: number }
  /** The question the most players got wrong or did not answer. */
  | {
      kind: "most_missed";
      questionNumber: number;
      missed: number;
      players: number;
    }
  /** A player who was the only one right on one or more questions. */
  | { kind: "only_one_right"; playerId: string; questionNumbers: number[] };

/** "Only one right" needs this many players; with two it is too common. */
export const ONLY_ONE_RIGHT_MIN_PLAYERS = 3;
/** A streak needs at least this many correct answers in a row. */
export const MIN_STREAK = 2;

/** Finds the awards of one quiz, in the order they are shown. */
export function findAwards(input: AwardsInput): Award[] {
  const voided = new Set(input.voidedQuestions);
  const players = new Set(input.playerIds);
  const questionNumbers = input.correctOptions
    .map((_, number) => number)
    .filter((number) => !voided.has(number));

  // The first answer of each player to each counted question.
  const answerOf = new Map<string, ScoredAnswer>();
  for (const answer of input.answers) {
    const key = `${answer.playerId}:${answer.questionNumber}`;
    const counts =
      players.has(answer.playerId) &&
      !voided.has(answer.questionNumber) &&
      input.correctOptions[answer.questionNumber] !== undefined;
    if (counts && !answerOf.has(key)) answerOf.set(key, answer);
  }
  const correctAnswer = (playerId: string, questionNumber: number) => {
    const answer = answerOf.get(`${playerId}:${questionNumber}`);
    return answer && answer.option === input.correctOptions[questionNumber]
      ? answer
      : null;
  };

  const awards: Award[] = [];

  // Fastest correct answer.
  let fastest: {
    playerIds: string[];
    questionNumber: number;
    ms: number;
  } | null = null;
  for (const questionNumber of questionNumbers) {
    for (const playerId of input.playerIds) {
      const answer = correctAnswer(playerId, questionNumber);
      if (!answer) continue;
      if (!fastest || answer.elapsedMs < fastest.ms) {
        fastest = {
          playerIds: [playerId],
          questionNumber,
          ms: answer.elapsedMs,
        };
      } else if (
        answer.elapsedMs === fastest.ms &&
        !fastest.playerIds.includes(playerId)
      ) {
        fastest.playerIds.push(playerId);
      }
    }
  }
  if (fastest) {
    awards.push({
      kind: "fastest",
      playerIds: fastest.playerIds,
      questionNumber: fastest.questionNumber,
      elapsedMs: fastest.ms,
    });
  }

  // Longest streak. Voided questions neither break nor extend a streak.
  let best = { playerIds: [] as string[], length: 0 };
  for (const playerId of input.playerIds) {
    let current = 0;
    let longest = 0;
    for (const questionNumber of questionNumbers) {
      current = correctAnswer(playerId, questionNumber) ? current + 1 : 0;
      longest = Math.max(longest, current);
    }
    if (longest > best.length)
      best = { playerIds: [playerId], length: longest };
    else if (longest === best.length) best.playerIds.push(playerId);
  }
  if (best.length >= MIN_STREAK) {
    awards.push({ kind: "streak", ...best });
  }

  // Most missed question. On a tie, the earliest question.
  const playerCount = input.playerIds.length;
  let mostMissed: { questionNumber: number; missed: number } | null = null;
  for (const questionNumber of questionNumbers) {
    const missed = input.playerIds.filter(
      (playerId) => !correctAnswer(playerId, questionNumber),
    ).length;
    if (missed > 0 && (!mostMissed || missed > mostMissed.missed)) {
      mostMissed = { questionNumber, missed };
    }
  }
  if (mostMissed) {
    awards.push({ kind: "most_missed", ...mostMissed, players: playerCount });
  }

  // The only one right.
  if (playerCount >= ONLY_ONE_RIGHT_MIN_PLAYERS) {
    const soleRight = new Map<string, number[]>();
    for (const questionNumber of questionNumbers) {
      const right = input.playerIds.filter((playerId) =>
        correctAnswer(playerId, questionNumber),
      );
      if (right.length === 1) {
        soleRight.set(right[0], [
          ...(soleRight.get(right[0]) ?? []),
          questionNumber,
        ]);
      }
    }
    for (const playerId of input.playerIds) {
      const numbers = soleRight.get(playerId);
      if (numbers) {
        awards.push({
          kind: "only_one_right",
          playerId,
          questionNumbers: numbers,
        });
      }
    }
  }

  return awards;
}
