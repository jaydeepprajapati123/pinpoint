import { z } from "zod";
import { isValidRoomCode, normalizeRoomCode } from "./room-code";

export const displayNameSchema = z
  .string()
  .trim()
  .min(1, "Enter your name")
  .max(40, "Keep it under 40 characters");

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, "Enter your email")
  .pipe(z.email("That email address doesn't look right"));

/** Supabase's default minimum is 6; 8 is a saner floor. bcrypt ignores bytes past 72. */
export const passwordSchema = z
  .string()
  .min(8, "Use at least 8 characters")
  .max(72, "Keep it under 72 characters");

export const roomNameSchema = z
  .string()
  .trim()
  .min(1, "Give the room a name")
  .max(60, "Keep it under 60 characters");

export const roomCodeSchema = z
  .string()
  .transform(normalizeRoomCode)
  .refine((code) => code.length === 8, "Codes are 8 characters")
  .refine(isValidRoomCode, "That code has characters rooms never use (like 0, O, 1, I or L)");

export const joinRoomResultSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("ok"), room_id: z.string(), code: z.string() }),
  z.object({ status: z.literal("not_found") }),
  z.object({ status: z.literal("rate_limited") }),
  z.object({ status: z.literal("locked") }),
]);

export type JoinRoomResult = z.infer<typeof joinRoomResultSchema>;

/** First validation message, for showing under a field. */
export function firstError(result: { success: false; error: z.ZodError }): string {
  return result.error.issues[0]?.message ?? "Invalid value";
}
