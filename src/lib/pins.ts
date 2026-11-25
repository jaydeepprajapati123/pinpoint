import { z } from "zod";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type { PinIcon, PinRecord, PinVisibility } from "@/lib/supabase/database.types";

export type { PinIcon, PinVisibility };

/** A pin as used by the UI (room_id dropped: pins are always loaded per room). */
export type Pin = Omit<PinRecord, "room_id">;

export const PIN_ICONS = [
  "pin",
  "flag",
  "star",
  "food",
  "coffee",
  "hotel",
  "fuel",
  "parking",
  "camera",
  "home",
  "alert",
] as const satisfies readonly PinIcon[];

export const PIN_ICON_LABELS: Record<PinIcon, string> = {
  pin: "Pin",
  flag: "Flag",
  star: "Star",
  food: "Food",
  coffee: "Coffee",
  hotel: "Hotel",
  fuel: "Fuel",
  parking: "Parking",
  camera: "Viewpoint",
  home: "Home",
  alert: "Warning",
};

export const PIN_COLORS = ["#ef4444", "#f97316", "#eab308", "#22c55e", "#14b8a6", "#3b82f6", "#a855f7", "#ec4899"] as const;

export const PIN_TITLE_MAX = 60;
export const PIN_MESSAGE_MAX = 500;

/** Pin fields a person edits in the form. */
export const pinFormSchema = z.object({
  title: z.string().trim().min(1, "Give the pin a title").max(PIN_TITLE_MAX, `Keep it under ${PIN_TITLE_MAX} characters`),
  message: z.string().trim().max(PIN_MESSAGE_MAX, `Keep it under ${PIN_MESSAGE_MAX} characters`),
  icon: z.enum(PIN_ICONS),
  color: z.string().regex(/^#[0-9a-f]{6}$/),
  visibility: z.enum(["private", "room"]),
});

export type PinFields = z.infer<typeof pinFormSchema>;

/** A pin row from a select, an insert/update result, or the `pin_upserted` broadcast. */
export const pinRowSchema = z.object({
  id: z.string(),
  owner_id: z.string(),
  lat: z.number(),
  lng: z.number(),
  title: z.string(),
  message: z.string(),
  icon: z.enum(PIN_ICONS).catch("pin"),
  color: z.string(),
  visibility: z.enum(["private", "room"]),
  created_at: z.string(),
  updated_at: z.string(),
});

export const pinRemovedSchema = z.object({ id: z.string() });

const COLUMNS = "id, owner_id, lat, lng, title, message, icon, color, visibility, created_at, updated_at";

const db = () => getSupabaseBrowserClient();

/** Shared pins in the room plus the caller's own private ones (RLS decides). */
export async function fetchPins(roomId: string): Promise<Pin[]> {
  const { data, error } = await db().from("pins").select(COLUMNS).eq("room_id", roomId);
  if (error) throw error;
  return data.map((row) => pinRowSchema.parse(row));
}

export async function createPin(roomId: string, at: { lat: number; lng: number }, fields: PinFields): Promise<Pin> {
  const { data, error } = await db()
    .from("pins")
    .insert({ room_id: roomId, lat: at.lat, lng: at.lng, ...fields })
    .select(COLUMNS)
    .single();
  if (error) throw error;
  return pinRowSchema.parse(data);
}

export async function updatePin(id: string, fields: Partial<PinFields> & { lat?: number; lng?: number }): Promise<Pin> {
  const { data, error } = await db().from("pins").update(fields).eq("id", id).select(COLUMNS).single();
  if (error) throw error;
  return pinRowSchema.parse(data);
}

export async function deletePin(id: string): Promise<void> {
  const { error } = await db().from("pins").delete().eq("id", id);
  if (error) throw error;
}

/** Keeps whichever version of a pin was updated last. */
export function newerPin(a: Pin | undefined, b: Pin): Pin {
  return a && Date.parse(a.updated_at) > Date.parse(b.updated_at) ? a : b;
}
