/// <reference types="vitest/globals" />
import {
  isValidNickname,
  isValidRoomCode,
  normalizeNickname,
  normalizeRoomCode,
} from "./room";

describe("room codes", () => {
  it("accepts 4 capital letters without I and O", () => {
    expect(isValidRoomCode("KQZP")).toBe(true);
    expect(isValidRoomCode("KQIP")).toBe(false);
    expect(isValidRoomCode("KQOP")).toBe(false);
    expect(isValidRoomCode("KQZ")).toBe(false);
    expect(isValidRoomCode("KQZPA")).toBe(false);
    expect(isValidRoomCode("KQ1P")).toBe(false);
  });

  it("normalizes typed codes to capitals without spaces", () => {
    expect(normalizeRoomCode(" kqzp ")).toBe("KQZP");
  });
});

describe("nicknames", () => {
  it("allows 1 to 16 characters, an emoji counting as one", () => {
    expect(isValidNickname("A")).toBe(true);
    expect(isValidNickname("x".repeat(16))).toBe(true);
    expect(isValidNickname("x".repeat(17))).toBe(false);
    expect(isValidNickname("🦊".repeat(16))).toBe(true);
    expect(isValidNickname("")).toBe(false);
  });

  it("trims spaces", () => {
    expect(normalizeNickname("  Anna ")).toBe("Anna");
  });
});
