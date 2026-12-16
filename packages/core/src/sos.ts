import { z } from "zod";
import type { LatLng } from "@pinpoint/core/geo/distance";
import type { MemberLocation } from "@pinpoint/core/locations";
import { getSupabase } from "@pinpoint/core/platform";
import type { PresenceExtras, SosAlert } from "@pinpoint/core/presence";

/**
 * SOS alerts (20261215000000_sos_and_push.sql). Stored, so an SOS stays when its sender's phone locks or
 * dies, and the database can notify everyone's phones. Versions of the website from before that only
 * use presence, so it's published there too.
 */

export type SosPosition = LatLng & { accuracy: number | null };

/** Shape of an sos_alerts row, both from a select and from the `sos_changed` broadcast. */
export const sosRowSchema = z
  .object({
    user_id: z.string(),
    lat: z.number(),
    lng: z.number(),
    accuracy_m: z.number().nullable(),
    started_at: z.string(),
    updated_at: z.string(),
  })
  .transform((row) => ({
    userId: row.user_id,
    sos: {
      at: Date.parse(row.updated_at),
      startedAt: Date.parse(row.started_at),
      lat: row.lat,
      lng: row.lng,
      accuracy: row.accuracy_m,
    } satisfies SosAlert,
  }));

export const sosRemovedSchema = z.object({ user_id: z.string() });

const db = getSupabase;

const args = (roomId: string, { lat, lng, accuracy }: SosPosition) => ({
  p_room_id: roomId,
  p_lat: lat,
  p_lng: lng,
  p_accuracy_m: accuracy,
});

/** Active alerts in the room, by user id, in server time. */
export async function fetchSos(roomId: string): Promise<Record<string, SosAlert>> {
  const { data, error } = await db()
    .from("sos_alerts")
    .select("user_id, lat, lng, accuracy_m, started_at, updated_at")
    .eq("room_id", roomId);
  if (error) throw error;
  return Object.fromEntries(
    data.map((row) => {
      const { userId, sos } = sosRowSchema.parse(row);
      return [userId, sos];
    }),
  );
}

/** Raises your SOS and notifies everyone's phones. Safe to repeat. */
export async function sendSos(roomId: string, position: SosPosition): Promise<void> {
  const { error } = await db().rpc("send_sos", args(roomId, position));
  if (error) throw error;
}

/** Updates where you are. False when the SOS has ended, maybe on another device. */
export async function moveSos(roomId: string, position: SosPosition): Promise<boolean> {
  const { data, error } = await db().rpc("move_sos", args(roomId, position));
  if (error) throw error;
  return data;
}

export async function endSos(roomId: string): Promise<void> {
  const { error } = await db().rpc("end_sos", { p_room_id: roomId });
  if (error) throw error;
}

/**
 * Everyone's SOS: the stored ones, plus those only published in presence by an older website. `stored` is
 * null when they couldn't be loaded.
 */
export function activeSos(
  stored: Record<string, SosAlert> | null,
  presence: Record<string, PresenceExtras>,
): Record<string, SosAlert> {
  const out: Record<string, SosAlert> = {};
  for (const [userId, { sos }] of Object.entries(presence)) {
    // A phone coming back may still publish an SOS that ended elsewhere, so the database decides.
    if (sos && !(stored && sos.stored)) out[userId] = sos;
  }
  return { ...out, ...stored };
}

/** Someone's SOS shows where they are even if they aren't sharing, unless their live position is newer. */
export function locationWithSos(
  userId: string,
  shared: MemberLocation | undefined,
  sos: SosAlert | undefined,
): MemberLocation | undefined {
  if (!sos || (shared && shared.updatedAt >= sos.at)) return shared;
  const { lat, lng, accuracy, at } = sos;
  return { userId, lat, lng, accuracy, heading: null, speed: null, updatedAt: at };
}
