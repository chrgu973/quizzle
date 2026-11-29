import { getSupabaseBrowserClient } from "./client";

// Reading and writing rooms and players from the browser.

export type Room = {
  id: string;
  code: string;
};

export type Player = {
  id: string;
  room_id: string;
  nickname: string;
  avatar: number;
  is_host: boolean;
  joined_at: string;
};

/** Creates a room. The host token goes into the "Scan to host" QR code. */
export async function createRoom(): Promise<Room & { hostToken: string }> {
  const { data, error } = await getSupabaseBrowserClient()
    .rpc("create_room")
    .single<{ room_id: string; room_code: string; host_token: string }>();
  if (error) throw error;
  return { id: data.room_id, code: data.room_code, hostToken: data.host_token };
}

/** Returns the room with this code, or null if there is none. */
export async function getRoom(
  code: string,
): Promise<(Room & { joining_open: boolean }) | null> {
  const { data, error } = await getSupabaseBrowserClient()
    .from("rooms")
    .select("id, code, joining_open")
    .eq("code", code)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function getPlayers(roomId: string): Promise<Player[]> {
  const { data, error } = await getSupabaseBrowserClient()
    .from("players")
    .select("*")
    .eq("room_id", roomId)
    .order("joined_at");
  if (error) throw error;
  return data;
}

// The error codes join_room() raises in the database.
const JOIN_ERRORS = [
  "room_not_found",
  "joining_closed",
  "invalid_nickname",
  "invalid_avatar",
  "invalid_host_token",
  "host_taken",
  "nickname_taken",
] as const;

export type JoinError = (typeof JOIN_ERRORS)[number] | "unknown";

export type JoinResult =
  { ok: true; player: Player } | { ok: false; error: JoinError };

export async function joinRoom(input: {
  code: string;
  nickname: string;
  avatar: number;
  hostToken: string | null;
}): Promise<JoinResult> {
  const { data, error } = await getSupabaseBrowserClient()
    .rpc("join_room", {
      p_code: input.code,
      p_nickname: input.nickname,
      p_avatar: input.avatar,
      p_host_token: input.hostToken,
    })
    .single<Player>();

  if (error) {
    const known = JOIN_ERRORS.find((code) => code === error.message);
    return { ok: false, error: known ?? "unknown" };
  }
  return { ok: true, player: data };
}

// Gives every channel a unique name. supabase-js reuses a channel with the
// same name while an old one is still closing, and React runs effects twice
// in development.
let channelCount = 0;

/**
 * Calls onPlayer for every player who joins the room from now on.
 * onSubscribed runs once the subscription works (again after a reconnect),
 * which is the moment to load the players who joined before.
 * Returns a function that stops the subscription.
 */
export function subscribeToNewPlayers(
  room: Room,
  handlers: {
    onPlayer: (player: Player) => void;
    onSubscribed: () => void;
    onError: () => void;
  },
): () => void {
  const supabase = getSupabaseBrowserClient();
  channelCount += 1;

  const channel = supabase
    .channel(`room:${room.code}:${channelCount}`)
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "players",
        filter: `room_id=eq.${room.id}`,
      },
      (payload) => handlers.onPlayer(payload.new as Player),
    )
    .subscribe((status) => {
      if (status === "SUBSCRIBED") handlers.onSubscribed();
      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        handlers.onError();
      }
    });

  return () => {
    void supabase.removeChannel(channel);
  };
}
