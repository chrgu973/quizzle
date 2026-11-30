import { LlmError } from "@/lib/llm/client";
import { isDifficulty } from "@/lib/llm/difficulty";
import { checkTopic } from "@/lib/llm/make-questions";
import { isValidTopic, normalizeTopic } from "@/lib/llm/topic";
import type { Language } from "@/lib/llm/types";
import {
  getSupabaseServerClient,
  hostRoomId,
  logEvent,
} from "@/lib/supabase/server";

// The topic check. The host's phone sends a topic; the answer is a clean
// title and the topic areas (saved as a new question set without questions
// yet), or the reason the topic was rejected.

export const maxDuration = 120;

export type TopicResponse =
  | { ok: true; setId: string; title: string; areas: string[] }
  | { ok: false; error: "rejected"; reason: string }
  | { ok: false; error: "invalid_request" | "not_host" | "llm_failed" };

const reply = (body: TopicResponse, status = 200) =>
  Response.json(body, { status });

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    playerToken?: unknown;
    topic?: unknown;
    language?: unknown;
    difficulty?: unknown;
  } | null;
  const topic = typeof body?.topic === "string" ? body.topic : "";
  const language: Language | null =
    body?.language === "en" || body?.language === "sv" ? body.language : null;
  const difficulty = isDifficulty(body?.difficulty) ? body.difficulty : null;
  if (
    !isValidTopic(topic) ||
    !language ||
    !difficulty ||
    typeof body?.playerToken !== "string"
  ) {
    return reply({ ok: false, error: "invalid_request" }, 400);
  }

  const roomId = await hostRoomId(body.playerToken);
  if (!roomId) return reply({ ok: false, error: "not_host" }, 403);

  const normalized = normalizeTopic(topic);
  let result: Awaited<ReturnType<typeof checkTopic>>;
  try {
    result = await checkTopic(normalized, language);
  } catch (error) {
    console.error("Topic check failed", error);
    await logEvent(roomId, "topic_check_failed", {
      topic: normalized,
      error: error instanceof LlmError ? error.code : "unknown",
      message: error instanceof Error ? error.message : String(error),
    });
    return reply({ ok: false, error: "llm_failed" }, 502);
  }

  const { check, stats } = result;
  if (!check.accepted) {
    await logEvent(roomId, "topic_rejected", {
      topic: normalized,
      reason: check.reason,
      ...stats,
    });
    return reply({ ok: false, error: "rejected", reason: check.reason });
  }

  const { data, error } = await getSupabaseServerClient()
    .from("question_sets")
    .insert({
      room_id: roomId,
      topic: normalized,
      title: check.title,
      areas: check.areas,
      language,
      difficulty,
    })
    .select("id")
    .single<{ id: string }>();
  if (error) throw error;

  await logEvent(roomId, "topic_accepted", {
    topic: normalized,
    set_id: data.id,
    title: check.title,
    areas: check.areas,
    ...stats,
  });
  return reply({
    ok: true,
    setId: data.id,
    title: check.title,
    areas: check.areas,
  });
}
