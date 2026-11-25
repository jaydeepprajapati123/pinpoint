/** Must match public.generate_room_code() in the database: no 0/O, 1/I/L. */
export const ROOM_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const ROOM_CODE_LENGTH = 8;

const ROOM_CODE_PATTERN = /^[A-HJKMNP-Z2-9]{8}$/;

/** Uppercases and strips spaces/dashes so "abcd-2345" and "ABCD 2345" both work. */
export function normalizeRoomCode(input: string): string {
  return input.toUpperCase().replace(/[\s-]/g, "");
}

export function isValidRoomCode(code: string): boolean {
  return ROOM_CODE_PATTERN.test(code);
}

/** "ABCD2345" → "ABCD-2345" for display. */
export function formatRoomCode(code: string): string {
  const normalized = normalizeRoomCode(code);
  if (normalized.length <= 4) return normalized;
  return `${normalized.slice(0, 4)}-${normalized.slice(4)}`;
}

export function roomPath(code: string): string {
  return `/r/${normalizeRoomCode(code)}`;
}
