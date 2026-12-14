/** Under this age a position counts as live. Senders heartbeat every 15 s while sharing. */
export const LIVE_FOR_MS = 45_000;
/** Past this age a position is shown as old (faded, "last seen"). */
export const STALE_AFTER_MS = 5 * 60_000;

export type Freshness = "live" | "recent" | "stale";

export function freshness(updatedAt: number, now: number): Freshness {
  const age = now - updatedAt;
  if (age < LIVE_FOR_MS) return "live";
  if (age < STALE_AFTER_MS) return "recent";
  return "stale";
}

/** "just now", "40 s ago", "3 min ago", "2 h ago", "4 d ago". Clock skew can make ages negative. */
export function formatAgo(updatedAt: number, now: number): string {
  const seconds = Math.max(0, Math.round((now - updatedAt) / 1000));
  if (seconds < 10) return "just now";
  if (seconds < 60) return `${seconds} s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.floor(hours / 24)} d ago`;
}

/** "±12 m", "±1.2 km" */
export function formatAccuracy(meters: number): string {
  return meters < 1000 ? `±${Math.round(meters)} m` : `±${(meters / 1000).toFixed(1)} km`;
}
