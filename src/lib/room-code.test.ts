import { describe, expect, it } from "vitest";
import {
  ROOM_CODE_ALPHABET,
  formatRoomCode,
  isValidRoomCode,
  normalizeRoomCode,
  roomPath,
} from "./room-code";
import { roomCodeSchema } from "./schemas";

describe("room codes", () => {
  it("alphabet has 31 unambiguous characters", () => {
    expect(ROOM_CODE_ALPHABET).toHaveLength(31);
    expect(new Set(ROOM_CODE_ALPHABET).size).toBe(31);
    for (const ch of "0O1IL") expect(ROOM_CODE_ALPHABET).not.toContain(ch);
  });

  it("validation regex accepts exactly the alphabet", () => {
    for (const ch of ROOM_CODE_ALPHABET) expect(isValidRoomCode(ch.repeat(8))).toBe(true);
    for (const ch of "0O1IL") expect(isValidRoomCode(ch.repeat(8))).toBe(false);
  });

  it("normalizes case, spaces and dashes", () => {
    expect(normalizeRoomCode(" abcd-2345 ")).toBe("ABCD2345");
    expect(normalizeRoomCode("ab cd 23 45")).toBe("ABCD2345");
  });

  it("rejects wrong lengths", () => {
    expect(isValidRoomCode("ABCD234")).toBe(false);
    expect(isValidRoomCode("ABCD23456")).toBe(false);
  });

  it("formats for display and URLs", () => {
    expect(formatRoomCode("abcd2345")).toBe("ABCD-2345");
    expect(roomPath("abcd-2345")).toBe("/r/ABCD2345");
  });

  it("schema normalizes and explains errors", () => {
    expect(roomCodeSchema.parse("abcd-2345")).toBe("ABCD2345");
    const tooShort = roomCodeSchema.safeParse("abc");
    expect(tooShort.success).toBe(false);
    const ambiguous = roomCodeSchema.safeParse("ABCD0000");
    expect(ambiguous.success).toBe(false);
  });
});
