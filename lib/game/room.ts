// Rules for room codes and nicknames. The database checks the same rules
// (see supabase/migrations/), these are for quick feedback in the browser.

// 4 uppercase letters without I and O, which look like 1 and 0.
const ROOM_CODE_PATTERN = /^[A-HJ-NP-Z]{4}$/;

export const ROOM_CODE_LENGTH = 4;
export const NICKNAME_MAX_LENGTH = 16;

export function normalizeRoomCode(input: string): string {
  return input.trim().toUpperCase();
}

export function isValidRoomCode(code: string): boolean {
  return ROOM_CODE_PATTERN.test(code);
}

export function normalizeNickname(input: string): string {
  return input.trim();
}

export function isValidNickname(nickname: string): boolean {
  // Count characters the way Postgres does (an emoji counts as one).
  const length = Array.from(nickname).length;
  return length >= 1 && length <= NICKNAME_MAX_LENGTH;
}
