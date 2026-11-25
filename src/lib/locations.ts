import { z } from "zod";
import type { Fix } from "@/lib/geo/throttle";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

/** A member's last-known position, as shown on the map. */
export type MemberLocation = {
  userId: string;
  lat: number;
  lng: number;
  accuracy: number | null;
  heading: number | null;
  speed: number | null;
  /** Server time of the update, ms since epoch. */
  updatedAt: number;
};

/** Shape of a member_locations row, both from a select and from the `location` broadcast. */
export const locationRowSchema = z
  .object({
    user_id: z.string(),
    lat: z.number(),
    lng: z.number(),
    accuracy_m: z.number().nullable(),
    heading: z.number().nullable(),
    speed_mps: z.number().nullable(),
    updated_at: z.string(),
  })
  .transform(
    (row): MemberLocation => ({
      userId: row.user_id,
      lat: row.lat,
      lng: row.lng,
      accuracy: row.accuracy_m,
      heading: row.heading,
      speed: row.speed_mps,
      updatedAt: Date.parse(row.updated_at),
    }),
  );

export const locationRemovedSchema = z.object({ user_id: z.string() });

/** Realtime topic for a room's live positions and presence (authorized by RLS on realtime.messages). */
export const roomChannelTopic = (roomId: string) => `room:${roomId}`;

const db = () => getSupabaseBrowserClient();

export async function fetchLocations(roomId: string): Promise<MemberLocation[]> {
  const { data, error } = await db()
    .from("member_locations")
    .select("user_id, lat, lng, accuracy_m, heading, speed_mps, updated_at")
    .eq("room_id", roomId);
  if (error) throw error;
  return data.map((row) => locationRowSchema.parse(row));
}

/** Returns false when the server dropped the update as too soon after the previous one. */
export async function sendLocation(roomId: string, fix: Fix): Promise<boolean> {
  const { data, error } = await db().rpc("update_my_location", {
    p_room_id: roomId,
    p_lat: fix.lat,
    p_lng: fix.lng,
    p_accuracy_m: fix.accuracy,
    p_heading: fix.heading,
    p_speed_mps: fix.speed,
  });
  if (error) throw error;
  return data;
}

/** Turning sharing off also deletes the stored position (database trigger). */
export async function setSharing(roomId: string, userId: string, on: boolean): Promise<void> {
  const { error } = await db()
    .from("room_members")
    .update({ is_sharing: on })
    .eq("room_id", roomId)
    .eq("user_id", userId);
  if (error) throw error;
}

/** Keeps whichever of two positions for the same member is newer. */
export function newer(a: MemberLocation | undefined, b: MemberLocation): MemberLocation {
  return a && a.updatedAt > b.updatedAt ? a : b;
}
