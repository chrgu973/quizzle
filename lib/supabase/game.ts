import type { ScoringMode } from "@/lib/game/scoring";
import { getSupabaseBrowserClient } from "./client";

// Calls that move a game forward. The database checks every one of them
// (see supabase/migrations/), using the secret tokens.

export type Answer = {
  player_id: string;
  question_number: number;
  option: number;
  /** Time from the question opening to the answer, by the database clock. */
  elapsed_ms: number;
};

/** One quiz in a room, with the settings it is played with. */
export type Quiz = {
  quiz_number: number;
  scoring_mode: ScoringMode;
  question_count: number;
  answer_seconds: number;
  started_at: string;
  /** Whether phones show the question text above the options. */
  question_text_on_phones: boolean;
};

/**
 * A question as the database shows it right now: from its countdown on, and
 * with its correct option only from its reveal on (null before that).
 */
export type QuizQuestion = {
  quiz_number: number;
  question_number: number;
  text: string;
  options: [string, string, string, string];
  correct: number | null;
};

const QUIZ_COLUMNS =
  "quiz_number, scoring_mode, question_count, answer_seconds, started_at, question_text_on_phones";

async function call(name: string, args: Record<string, unknown>) {
  const { data, error } = await getSupabaseBrowserClient().rpc(name, args);
  if (error) throw error;
  return data as unknown;
}

// Host phone ---------------------------------------------------------------

export async function startQuiz(
  playerToken: string,
  settings: {
    scoringMode: ScoringMode;
    answerSeconds: number;
    /** The questions to play, made by /api/questions. */
    questionSetId: string;
    questionTextOnPhones: boolean;
  },
): Promise<void> {
  await call("start_quiz", {
    p_player_token: playerToken,
    p_scoring_mode: settings.scoringMode,
    p_answer_seconds: settings.answerSeconds,
    p_question_set_id: settings.questionSetId,
    p_question_text_on_phones: settings.questionTextOnPhones,
  });
}

/** Returns false if there was nothing to pause. */
export async function pauseGame(playerToken: string): Promise<boolean> {
  return (await call("pause_game", { p_player_token: playerToken })) as boolean;
}

/** Returns false if the game was not paused. */
export async function resumeGame(playerToken: string): Promise<boolean> {
  return (await call("resume_game", {
    p_player_token: playerToken,
  })) as boolean;
}

/** Voids the current question, during the question or its reveal. */
export async function voidQuestion(playerToken: string): Promise<void> {
  await call("void_question", { p_player_token: playerToken });
}

// Phones -------------------------------------------------------------------

// The error codes submit_answer() raises in the database.
const ANSWER_ERRORS = [
  "question_not_open",
  "paused",
  "too_late",
  "already_answered",
] as const;

export type AnswerError = (typeof ANSWER_ERRORS)[number] | "unknown";

export async function submitAnswer(
  playerToken: string,
  option: number,
): Promise<{ ok: true } | { ok: false; error: AnswerError }> {
  const { error } = await getSupabaseBrowserClient().rpc("submit_answer", {
    p_player_token: playerToken,
    p_option: option,
  });
  if (error) {
    const known = ANSWER_ERRORS.find((code) => code === error.message);
    return { ok: false, error: known ?? "unknown" };
  }
  return { ok: true };
}

// Shared screen (the game clock) -------------------------------------------
// Each returns false if the room had already moved on, which is harmless.

/** countdown -> question */
export async function openQuestion(screenToken: string): Promise<boolean> {
  return (await call("open_question", {
    p_screen_token: screenToken,
  })) as boolean;
}

/** question -> reveal */
export async function revealQuestion(screenToken: string): Promise<boolean> {
  return (await call("reveal_question", {
    p_screen_token: screenToken,
  })) as boolean;
}

/** reveal -> countdown to the next question, or results after the last one */
export async function nextQuestion(screenToken: string): Promise<boolean> {
  return (await call("next_question", {
    p_screen_token: screenToken,
  })) as boolean;
}

// Reading ------------------------------------------------------------------

export async function getQuiz(
  roomId: string,
  quizNumber: number,
): Promise<Quiz> {
  const { data, error } = await getSupabaseBrowserClient()
    .from("quizzes")
    .select(QUIZ_COLUMNS)
    .eq("room_id", roomId)
    .eq("quiz_number", quizNumber)
    .single<Quiz>();
  if (error) throw error;
  return data;
}

/**
 * Answers in one quiz, to one question or to all of them. The database hides
 * the answers to a question while it is open.
 */
export async function getAnswers(
  roomId: string,
  quizNumber: number,
  questionNumber?: number,
): Promise<Answer[]> {
  let query = getSupabaseBrowserClient()
    .from("answers")
    .select("player_id, question_number, option, elapsed_ms")
    .eq("room_id", roomId)
    .eq("quiz_number", quizNumber);
  if (questionNumber !== undefined) {
    query = query.eq("question_number", questionNumber);
  }
  const { data, error } = await query;
  if (error) throw error;
  return data;
}

/**
 * The option this player chose for one question, or null if they have not
 * answered it. Used to show the answer again after a reload.
 */
export async function getMyAnswer(
  roomId: string,
  quizNumber: number,
  questionNumber: number,
  playerId: string,
): Promise<number | null> {
  const { data, error } = await getSupabaseBrowserClient()
    .from("answers")
    .select("option")
    .eq("room_id", roomId)
    .eq("quiz_number", quizNumber)
    .eq("question_number", questionNumber)
    .eq("player_id", playerId)
    .maybeSingle<{ option: number }>();
  if (error) throw error;
  return data?.option ?? null;
}

/** The question numbers the host voided in one quiz. */
export async function getVoidedQuestions(
  roomId: string,
  quizNumber: number,
): Promise<number[]> {
  const { data, error } = await getSupabaseBrowserClient()
    .from("voided_questions")
    .select("question_number")
    .eq("room_id", roomId)
    .eq("quiz_number", quizNumber);
  if (error) throw error;
  return data.map((row) => row.question_number as number);
}

/**
 * The questions of one quiz, or of every quiz in the room, that may be seen
 * right now (see QuizQuestion).
 */
export async function getQuestions(
  roomId: string,
  quizNumber?: number,
): Promise<QuizQuestion[]> {
  return (await call("get_questions", {
    p_room_id: roomId,
    p_quiz_number: quizNumber ?? null,
  })) as QuizQuestion[];
}

export type VoidedQuestion = { quiz_number: number; question_number: number };

/**
 * Everything played in a room so far (a game night): all quizzes with their
 * questions, answers and voided questions. Answers to an open question are hidden by
 * the database, so call this between questions or after a quiz.
 */
export async function getGameNight(roomId: string): Promise<{
  quizzes: Quiz[];
  answers: (Answer & { quiz_number: number })[];
  voided: VoidedQuestion[];
  questions: QuizQuestion[];
}> {
  const supabase = getSupabaseBrowserClient();
  const [quizzes, answers, voided, questions] = await Promise.all([
    supabase
      .from("quizzes")
      .select(QUIZ_COLUMNS)
      .eq("room_id", roomId)
      .order("quiz_number")
      .returns<Quiz[]>(),
    getAllAnswers(roomId),
    supabase
      .from("voided_questions")
      .select("quiz_number, question_number")
      .eq("room_id", roomId),
    getQuestions(roomId),
  ]);
  if (quizzes.error) throw quizzes.error;
  if (voided.error) throw voided.error;
  return { quizzes: quizzes.data, answers, voided: voided.data, questions };
}

// Supabase returns at most 1,000 rows per request, and a long game night can
// have more answers than that, so they are loaded page by page.
const PAGE_SIZE = 1000;

async function getAllAnswers(
  roomId: string,
): Promise<(Answer & { quiz_number: number })[]> {
  const all: (Answer & { quiz_number: number })[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await getSupabaseBrowserClient()
      .from("answers")
      .select("player_id, quiz_number, question_number, option, elapsed_ms")
      .eq("room_id", roomId)
      .order("id")
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    all.push(...data);
    if (data.length < PAGE_SIZE) return all;
  }
}
