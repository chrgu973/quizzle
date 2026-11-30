import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// The Supabase client for API routes. It uses the secret key, which skips
// Row Level Security, so it must never reach a browser ("server-only" makes
// the build fail if a client component imports this file).

let client: SupabaseClient | null = null;

export function getSupabaseServerClient(): SupabaseClient {
  if (client) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) {
    throw new Error(
      "Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY on the server",
    );
  }
  client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return client;
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

/** The room of the host with this player token, or null if it isn't one. */
export async function hostRoomId(playerToken: string): Promise<string | null> {
  if (!isUuid(playerToken)) return null;
  const { data, error } = await getSupabaseServerClient().rpc(
    "room_id_for_host",
    { p_player_token: playerToken },
  );
  if (error) {
    if (error.message === "not_host") return null;
    throw error;
  }
  return data as string;
}

/**
 * Adds a row to the events log. Never throws: a failed log line must not
 * break the game.
 */
export async function logEvent(
  roomId: string | null,
  kind: string,
  data: Record<string, unknown>,
): Promise<void> {
  try {
    const { error } = await getSupabaseServerClient()
      .from("events")
      .insert({ room_id: roomId, kind, data });
    if (error) throw error;
  } catch (error) {
    console.error(`Could not log the event "${kind}"`, error);
  }
}
