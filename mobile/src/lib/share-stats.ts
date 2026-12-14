import { LIVE_FOR_MS } from "@pinpoint/core/geo/freshness";

/** What happened during a sharing session: the evidence for the locked-phone test in PHASE0.md. */
export type ShareStats = {
  startedAt: number;
  fixes: number;
  sent: number;
  /** Positions sent while the app wasn't on screen. */
  sentInBackground: number;
  failed: number;
  lastSentAt: number | null;
  longestGapMs: number;
  /** How often roommates would have seen this person stop being "live". */
  gapsOverLive: number;
  lastError: string | null;
  batteryAtStart: number | null;
  battery: number | null;
};

export const newStats = (now: number, battery: number | null): ShareStats => ({
  startedAt: now,
  fixes: 0,
  sent: 0,
  sentInBackground: 0,
  failed: 0,
  lastSentAt: null,
  longestGapMs: 0,
  gapsOverLive: 0,
  lastError: null,
  batteryAtStart: battery,
  battery,
});

export function recordSent(s: ShareStats, now: number, background: boolean): ShareStats {
  const gap = now - (s.lastSentAt ?? s.startedAt);
  return {
    ...s,
    sent: s.sent + 1,
    sentInBackground: s.sentInBackground + (background ? 1 : 0),
    lastSentAt: now,
    longestGapMs: Math.max(s.longestGapMs, gap),
    gapsOverLive: s.gapsOverLive + (gap > LIVE_FOR_MS ? 1 : 0),
  };
}

export const recordFailed = (s: ShareStats, message: string): ShareStats => ({
  ...s,
  failed: s.failed + 1,
  lastError: message,
});
