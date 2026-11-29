import { getSupabaseBrowserClient } from "./client";

// Calls that move a game forward. The database checks every one of them
// (see supabase/migrations/), using the secret tokens.

export type Answer = {
  player_id: string;
  option: number;
  answered_at: string;
};

async function call(name: string, args: Record<string, unknown>) {
  const { data, error } = await getSupabaseBrowserClient().rpc(name, args);
  if (error) throw error;
  return data as unknown;
}

// Host phone ---------------------------------------------------------------

export async function startQuiz(playerToken: string): Promise<void> {
  await call("start_quiz", { p_player_token: playerToken });
}

// Phones -------------------------------------------------------------------

// The error codes submit_answer() raises in the database.
const ANSWER_ERRORS = [
  "question_not_open",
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

export async function openQuestion(
  screenToken: string,
  answerSeconds: number,
): Promise<boolean> {
  return (await call("open_question", {
    p_screen_token: screenToken,
    p_answer_seconds: answerSeconds,
  })) as boolean;
}

export async function revealQuestion(screenToken: string): Promise<boolean> {
  return (await call("reveal_question", {
    p_screen_token: screenToken,
  })) as boolean;
}

export async function finishQuiz(screenToken: string): Promise<boolean> {
  return (await call("finish_quiz", {
    p_screen_token: screenToken,
  })) as boolean;
}

/** The answers of one quiz. The database hides them while the question is open. */
export async function getAnswers(
  roomId: string,
  quizNumber: number,
): Promise<Answer[]> {
  const { data, error } = await getSupabaseBrowserClient()
    .from("answers")
    .select("player_id, option, answered_at")
    .eq("room_id", roomId)
    .eq("quiz_number", quizNumber);
  if (error) throw error;
  return data;
}
