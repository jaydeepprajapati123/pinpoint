/**
 * Timed location sharing: stop by itself after a while, or when navigation says you've arrived.
 * Each app keeps the timer on the device, since the device is what does the sharing.
 */

export type ShareTimer = { kind: "for"; until: number; label: string } | { kind: "arrive" } | null;

export const SHARE_DURATIONS = [
  { label: "1 h", ms: 60 * 60_000 },
  { label: "8 h", ms: 8 * 60 * 60_000 },
] as const;

/** Whether a "for a while" timer has run out. */
export function shareTimerExpired(timer: ShareTimer, now: number): boolean {
  return timer?.kind === "for" && now >= timer.until;
}

/** "Stops in 42 min" / "Stops in 3 h 5 min". */
export function formatTimeLeft(until: number, now: number): string {
  const min = Math.max(1, Math.ceil((until - now) / 60_000));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}
