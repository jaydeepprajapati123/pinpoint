import { z } from "zod";
import { etaShareSchema, type EtaShare } from "@pinpoint/core/eta";
import { TRAVEL_MODES } from "@pinpoint/core/routing/types";

/**
 * Extra, short-lived things a member publishes in their Realtime presence alongside "I'm online".
 * Presence is the one thing members may send on the room channel themselves, and it disappears when
 * they close the room, which suits all of these.
 */

/** An SOS: the exact position, and since when. Also stored in the database, see sos.ts. */
export const sosSchema = z.object({
  /** Time of the position. */
  at: z.number().finite(),
  /** When it was raised; older versions of the website leave it out. */
  startedAt: z.number().finite().optional(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracy: z.number().finite().nonnegative().nullable(),
  /** Also in the database, which then says whether it's still active. */
  stored: z.boolean().optional(),
});
export type SosAlert = z.infer<typeof sosSchema>;

export const batterySchema = z.object({
  /** 0–1. */
  level: z.number().min(0).max(1),
  charging: z.boolean(),
});
export type BatteryInfo = z.infer<typeof batterySchema>;

/** Rounded to 5 % steps, so roommates aren't sent an update for every 1 %. */
export const roundBattery = (level: number) => Math.round(level * 20) / 20;

/** Low enough to show on the map (20 %), as their position may soon stop. */
export const isLowBattery = ({ level, charging }: BatteryInfo) => !charging && level <= 0.2;

/** Leading a convoy to a shared pin; others can join. */
export const convoySchema = z.object({
  pinId: z.string().min(1),
  mode: z.enum(TRAVEL_MODES),
  /** Only tells one convoy from the next, so it's left on the leader's clock. */
  startedAt: z.number().finite(),
});
export type ConvoyLead = z.infer<typeof convoySchema>;

export type PresenceExtras = {
  convoy?: ConvoyLead;
  eta?: EtaShare;
  sos?: SosAlert;
  battery?: BatteryInfo;
  /** Sharing a ~500 m approximate position on purpose. */
  approximate?: boolean;
};

const optional = <T extends z.ZodType>(schema: T) => schema.optional().catch(undefined);

const metaSchema = z.object({
  eta: optional(etaShareSchema),
  sos: optional(sosSchema),
  battery: optional(batterySchema),
  approximate: optional(z.boolean()),
  convoy: optional(convoySchema),
});

/** Moves the times in `extras` by `ms`, to send them in server time and show them in this device's. */
export function shiftTimes<T extends Partial<PresenceExtras>>(extras: T, ms: number): T {
  const { eta, sos } = extras;
  return {
    ...extras,
    ...(eta && { eta: { ...eta, arriveAt: eta.arriveAt + ms, sentAt: eta.sentAt + ms } }),
    ...(sos && {
      sos: { ...sos, at: sos.at + ms, ...(sos.startedAt !== undefined && { startedAt: sos.startedAt + ms }) },
    }),
  };
}

/**
 * Reads everyone's extras out of a presence state (`{ [userId]: metas[] }`). Someone with the room
 * open in several tabs has several metas: the newest ETA and SOS win, and a flag set in any tab counts.
 */
export function parsePresence(state: Record<string, unknown[]>): Record<string, PresenceExtras> {
  const out: Record<string, PresenceExtras> = {};
  for (const [userId, metas] of Object.entries(state)) {
    const merged: PresenceExtras = {};
    for (const meta of metas) {
      const parsed = metaSchema.safeParse(meta ?? {});
      if (!parsed.success) continue;
      const { eta, sos, battery, approximate, convoy } = parsed.data;
      if (convoy && (!merged.convoy || convoy.startedAt > merged.convoy.startedAt)) merged.convoy = convoy;
      if (eta && (!merged.eta || eta.sentAt > merged.eta.sentAt)) merged.eta = eta;
      if (sos && (!merged.sos || sos.at > merged.sos.at)) merged.sos = sos;
      if (battery) merged.battery = battery;
      if (approximate) merged.approximate = true;
    }
    if (Object.keys(merged).length > 0) out[userId] = merged;
  }
  return out;
}
