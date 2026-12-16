import { z } from "zod";
import type { Fix } from "@pinpoint/core/geo/throttle";
import { getSupabase } from "@pinpoint/core/platform";
import type { BatteryInfo } from "@pinpoint/core/presence";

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
  /** Stored with the position by phones, which can't publish it in presence while locked. */
  battery?: BatteryInfo;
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
    battery_pct: z.number().min(0).max(100).nullish(),
    is_charging: z.boolean().nullish(),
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
      ...(typeof row.battery_pct === "number" && {
        battery: { level: row.battery_pct / 100, charging: row.is_charging ?? false },
      }),
    }),
  );

export const locationRemovedSchema = z.object({ user_id: z.string() });

/** Realtime topic for a room's live positions and presence (authorized by RLS on realtime.messages). */
export const roomChannelTopic = (roomId: string) => `room:${roomId}`;

const db = getSupabase;

export async function fetchLocations(roomId: string): Promise<MemberLocation[]> {
  const { data, error } = await db()
    .from("member_locations")
    // Everything: naming the battery columns would fail where their migration hasn't been run.
    .select("*")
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

/** Stores this phone's battery level with its position. False when there's no position yet. */
export async function sendBattery(roomId: string, battery: BatteryInfo): Promise<boolean> {
  const { data, error } = await db().rpc("update_my_battery", {
    p_room_id: roomId,
    p_pct: Math.round(battery.level * 100),
    p_charging: battery.charging,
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
