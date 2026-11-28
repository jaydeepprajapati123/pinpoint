import { z } from "zod";
import { TRAVEL_MODES, type TravelMode } from "@/lib/routing/types";

/**
 * Live ETA sharing. While you navigate to a shared pin (and share your location), your arrival time
 * rides along in your Realtime presence, so it disappears by itself when you close the room.
 */

/** What a member publishes about where they're heading. */
export type EtaShare = {
  pinId: string;
  /** Expected arrival, ms since epoch (sender's clock). */
  arriveAt: number;
  remainingM: number;
  mode: TravelMode;
  /** When this estimate was made, ms since epoch. */
  sentAt: number;
};

export const etaShareSchema = z.object({
  pinId: z.string().min(1),
  arriveAt: z.number().finite(),
  remainingM: z.number().finite().nonnegative(),
  mode: z.enum(TRAVEL_MODES),
  sentAt: z.number().finite(),
});

/** Re-publish when the arrival time moves by at least this much… */
const RESEND_SHIFT_MS = 30_000;
/** …or at least this often, so viewers can tell the estimate is still current. */
const RESEND_EVERY_MS = 60_000;
/** An estimate older than this is ignored (e.g. the sender's tab is asleep in the background). */
export const ETA_MAX_AGE_MS = 5 * 60_000;

/** Whether `next` is worth sending, given what was last sent. */
export function shouldResendEta(prev: EtaShare | null, next: EtaShare | null): boolean {
  if (!prev || !next) return prev !== next;
  if (prev.pinId !== next.pinId || prev.mode !== next.mode) return true;
  if (Math.abs(prev.arriveAt - next.arriveAt) >= RESEND_SHIFT_MS) return true;
  return next.sentAt - prev.sentAt >= RESEND_EVERY_MS;
}

/**
 * Reads everyone's ETA out of a presence state (`{ [userId]: metas[] }`). A user with the room open
 * in several tabs may have several metas; the newest estimate wins.
 */
export function etasFromPresence(state: Record<string, unknown[]>): Record<string, EtaShare> {
  const out: Record<string, EtaShare> = {};
  for (const [userId, metas] of Object.entries(state)) {
    for (const meta of metas) {
      const raw = (meta as { eta?: unknown } | null)?.eta;
      if (raw == null) continue;
      const parsed = etaShareSchema.safeParse(raw);
      if (!parsed.success) continue;
      const current = out[userId];
      if (!current || parsed.data.sentAt > current.sentAt) out[userId] = parsed.data;
    }
  }
  return out;
}

/** ETAs that are recent enough to show. */
export function freshEtas(etas: Record<string, EtaShare>, now: number): Record<string, EtaShare> {
  const out: Record<string, EtaShare> = {};
  for (const [userId, eta] of Object.entries(etas)) {
    if (now - eta.sentAt <= ETA_MAX_AGE_MS) out[userId] = eta;
  }
  return out;
}

/** Seconds until arrival, never negative. */
export function secondsLeft(eta: EtaShare, now: number): number {
  return Math.max(0, (eta.arriveAt - now) / 1000);
}
