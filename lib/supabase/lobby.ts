import { getSupabaseBrowserClient } from "./client";

// Reading and writing rooms and players from the browser.

export type Room = {
  id: string;
  code: string;
};

/**
 * lobby -> (countdown -> question -> reveal) for each question -> results.
 * The next quiz starts from results.
 */
export type Phase = "lobby" | "countdown" | "question" | "reveal" | "results";

/** The parts of a room that change during a game. */
export type RoomState = Room & {
  joining_open: boolean;
  phase: Phase;
  quiz_number: number;
  /** Which question of the current quiz is on, counting from 0. */
  question_number: number;
  /** When the host paused the game; null while it runs. */
  paused_at: string | null;
  /** Whether the host voided the current question. */
  question_voided: boolean;
};

export type Player = {
  id: string;
  room_id: string;
  nickname: string;
  avatar: number;
  is_host: boolean;
  joined_at: string;
};

/**
 * Creates a room. The host token goes into the "Scan to host" QR code. The
 * screen token stays with the shared screen, which runs the game clock.
 */
export async function createRoom(): Promise<
  Room & { hostToken: string; screenToken: string }
> {
  const { data, error } = await getSupabaseBrowserClient()
    .rpc("create_room")
    .single<{
      room_id: string;
      room_code: string;
      host_token: string;
      screen_token: string;
    }>();
  if (error) throw error;
  return {
    id: data.room_id,
    code: data.room_code,
    hostToken: data.host_token,
    screenToken: data.screen_token,
  };
}

const ROOM_STATE_COLUMNS =
  "id, code, joining_open, phase, quiz_number, question_number, paused_at, question_voided";

/** Returns the room with this code, or null if there is none. */
export async function getRoom(code: string): Promise<RoomState | null> {
  const { data, error } = await getSupabaseBrowserClient()
    .from("rooms")
    .select(ROOM_STATE_COLUMNS)
    .eq("code", code)
    .maybeSingle<RoomState>();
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
  | { ok: true; player: Player; playerToken: string }
  | { ok: false; error: JoinError };

/**
 * Joins a room. The player token proves to the database that later calls
 * (answering, and starting for the host) come from this phone.
 */
export async function joinRoom(input: {
  code: string;
  nickname: string;
  avatar: number;
  hostToken: string | null;
}): Promise<JoinResult> {
  const { data, error } = await getSupabaseBrowserClient().rpc("join_room", {
    p_code: input.code,
    p_nickname: input.nickname,
    p_avatar: input.avatar,
    p_host_token: input.hostToken,
  });

  if (error) {
    const known = JOIN_ERRORS.find((code) => code === error.message);
    return { ok: false, error: known ?? "unknown" };
  }
  const result = data as { player: Player; token: string };
  return { ok: true, player: result.player, playerToken: result.token };
}

// The screen token is kept in sessionStorage, so the shared screen still has
// it after moving from "/" to "/screen/[code]" or after a reload.
const screenTokenKey = (code: string) => `quizzle:screen-token:${code}`;

export function saveScreenToken(code: string, token: string): void {
  sessionStorage.setItem(screenTokenKey(code), token);
}

/** Null if this browser tab is not the shared screen that created the room. */
export function loadScreenToken(code: string): string | null {
  return sessionStorage.getItem(screenTokenKey(code));
}

/** What a phone remembers about the player it joined as. */
export type SavedPlayer = {
  roomId: string;
  playerId: string;
  playerToken: string;
};

// The player is saved in two places. sessionStorage belongs to this browser
// tab, so a reload rejoins without asking. localStorage is shared by all tabs
// and survives closing the tab, so a new tab on the same phone can offer to
// continue as that player (and someone testing with several tabs can still
// join as someone else).
const playerKey = (code: string) => `quizzle:player:${code}`;

export function savePlayer(code: string, saved: SavedPlayer): void {
  const value = JSON.stringify(saved);
  sessionStorage.setItem(playerKey(code), value);
  localStorage.setItem(playerKey(code), value);
}

function readSavedPlayer(storage: Storage, code: string): SavedPlayer | null {
  try {
    const value: unknown = JSON.parse(storage.getItem(playerKey(code)) ?? "");
    const saved = value as Partial<SavedPlayer> | null;
    return typeof saved?.roomId === "string" &&
      typeof saved.playerId === "string" &&
      typeof saved.playerToken === "string"
      ? (saved as SavedPlayer)
      : null;
  } catch {
    return null;
  }
}

/**
 * The player this phone joined the room as, if any. sameTab tells whether
 * it was this browser tab.
 */
export function loadSavedPlayer(
  code: string,
): (SavedPlayer & { sameTab: boolean }) | null {
  const inTab = readSavedPlayer(sessionStorage, code);
  if (inTab) return { ...inTab, sameTab: true };
  const onPhone = readSavedPlayer(localStorage, code);
  return onPhone ? { ...onPhone, sameTab: false } : null;
}

// Live updates -----------------------------------------------------------------

export type SubscriptionHandlers = {
  /**
   * Runs once the subscription works, and again after a reconnect. That is
   * the moment to load what is already there, so nothing is missed.
   */
  onSubscribed: () => void;
};

// Gives every channel a unique name. supabase-js reuses a channel with the
// same name while an old one is still closing, and React runs effects twice
// in development.
let channelCount = 0;

function listen<Row>(
  room: Room,
  change: {
    event: "INSERT" | "UPDATE";
    table: "players" | "rooms";
    filter: string;
  },
  onRow: (row: Row) => void,
  handlers: SubscriptionHandlers,
): () => void {
  const supabase = getSupabaseBrowserClient();
  channelCount += 1;

  const channel = supabase
    .channel(`room:${room.code}:${channelCount}`)
    .on("postgres_changes", { schema: "public", ...change }, (payload) =>
      onRow(payload.new as Row),
    )
    .subscribe((status) => {
      if (status === "SUBSCRIBED") handlers.onSubscribed();
      // The connection dropped, for example while the tab was in the
      // background. supabase-js reconnects by itself, and onSubscribed runs
      // again when it is back, so this is only a warning.
      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        console.warn(`Live connection lost (${status}), reconnecting`);
      }
    });

  return () => {
    void supabase.removeChannel(channel);
  };
}

/**
 * Calls onPlayer for every player who joins the room from now on.
 * Returns a function that stops the subscription.
 */
export function subscribeToNewPlayers(
  room: Room,
  onPlayer: (player: Player) => void,
  handlers: SubscriptionHandlers,
): () => void {
  return listen(
    room,
    { event: "INSERT", table: "players", filter: `room_id=eq.${room.id}` },
    onPlayer,
    handlers,
  );
}

/**
 * Calls onChange every time the room changes, for example its phase.
 * Returns a function that stops the subscription.
 */
export function subscribeToRoom(
  room: Room,
  onChange: (room: RoomState) => void,
  handlers: SubscriptionHandlers,
): () => void {
  return listen(
    room,
    { event: "UPDATE", table: "rooms", filter: `id=eq.${room.id}` },
    onChange,
    handlers,
  );
}
