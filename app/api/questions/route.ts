import { LlmError } from "@/lib/llm/client";
import { isDifficulty, questionPlan } from "@/lib/llm/difficulty";
import { makeQuestions } from "@/lib/llm/make-questions";
import type { Difficulty, Language } from "@/lib/llm/types";
import {
  getSupabaseServerClient,
  hostRoomId,
  isUuid,
  logEvent,
} from "@/lib/supabase/server";

// Makes the questions for a checked topic (a question set from /api/topic).
// Asking again for a set that already has questions makes a new set for the
// same topic: the host's "New questions" button. The host never sees the
// questions; the answer only says how many there are.

// Generation can take a minute or more on the free tier's rate limits.
export const maxDuration = 300;

export type QuestionsResponse =
  | { ok: true; setId: string; questionCount: number }
  | {
      ok: false;
      error:
        | "invalid_request"
        | "not_host"
        | "too_few_questions"
        | "busy"
        | "llm_failed";
    };

const reply = (body: QuestionsResponse, status = 200) =>
  Response.json(body, { status });

type QuestionSet = {
  id: string;
  room_id: string;
  topic: string;
  title: string;
  areas: string[];
  language: Language;
  difficulty: Difficulty;
};

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    playerToken?: unknown;
    setId?: unknown;
    count?: unknown;
    verify?: unknown;
  } | null;
  const count = body?.count;
  if (
    typeof body?.playerToken !== "string" ||
    !isUuid(body.setId) ||
    typeof count !== "number" ||
    !Number.isInteger(count) ||
    count < 5 ||
    count > 30
  ) {
    return reply({ ok: false, error: "invalid_request" }, 400);
  }

  const roomId = await hostRoomId(body.playerToken);
  if (!roomId) return reply({ ok: false, error: "not_host" }, 403);

  const supabase = getSupabaseServerClient();
  const { data: found, error: findError } = await supabase
    .from("question_sets")
    .select("id, room_id, topic, title, areas, language, difficulty")
    .eq("id", body.setId)
    .eq("room_id", roomId)
    .maybeSingle<QuestionSet>();
  if (findError) throw findError;
  if (!found) return reply({ ok: false, error: "invalid_request" }, 400);

  // A set gets its questions once. "New questions" makes a new set.
  let set = found;
  const { count: existing, error: countError } = await supabase
    .from("set_questions")
    .select("question_number", { count: "exact", head: true })
    .eq("set_id", found.id);
  if (countError) throw countError;
  if (existing) {
    const { data: created, error } = await supabase
      .from("question_sets")
      .insert({
        room_id: found.room_id,
        topic: found.topic,
        title: found.title,
        areas: found.areas,
        language: found.language,
        difficulty: found.difficulty,
      })
      .select("id, room_id, topic, title, areas, language, difficulty")
      .single<QuestionSet>();
    if (error) throw error;
    set = created;
    await logEvent(roomId, "set_regenerated", {
      from_set_id: found.id,
      set_id: set.id,
    });
  }

  let made: Awaited<ReturnType<typeof makeQuestions>>;
  try {
    made = await makeQuestions({
      title: set.title,
      areas: set.areas,
      language: set.language,
      plan: questionPlan(
        isDifficulty(set.difficulty) ? set.difficulty : "medium",
        count,
      ),
      // On unless the host turned it off (a testing setting).
      verify: body.verify !== false,
    });
  } catch (error) {
    console.error("Question generation failed", error);
    const code = error instanceof LlmError ? error.code : "unknown";
    await logEvent(roomId, "generation_failed", {
      set_id: set.id,
      count,
      error: code,
      message: error instanceof Error ? error.message : String(error),
      // How far it got, and why questions were dropped.
      ...(error instanceof LlmError ? error.details : {}),
    });
    if (code === "too_few_questions") {
      return reply({ ok: false, error: "too_few_questions" }, 502);
    }
    if (code === "rate_limited") {
      return reply({ ok: false, error: "busy" }, 503);
    }
    return reply({ ok: false, error: "llm_failed" }, 502);
  }

  const { error: insertError } = await supabase.from("set_questions").insert(
    made.questions.map((question, number) => ({
      set_id: set.id,
      question_number: number,
      text: question.text,
      options: question.options,
      correct: question.correct,
      area: question.area,
      difficulty: question.difficulty,
    })),
  );
  if (insertError) throw insertError;

  await logEvent(roomId, "questions_generated", {
    set_id: set.id,
    requested: count,
    used: made.questions.length,
    ...made.stats,
  });
  return reply({
    ok: true,
    setId: set.id,
    questionCount: made.questions.length,
  });
}
