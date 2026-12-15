import { formatDistance } from "@pinpoint/core/directions";
import type { EtaShare } from "@pinpoint/core/eta";

/**
 * Convoy mode: a leader navigating to a shared pin invites the room to follow. Everyone heading to
 * the same pin counts as part of the convoy; comparing ETAs shows who's falling behind.
 */

/** Further behind the leader than this (seconds of arrival time) counts as falling behind. */
export const BEHIND_AFTER_S = 5 * 60;

/** Seconds a member would arrive after the leader (negative: ahead), or null if not in the convoy. */
export function convoyLag(leader: EtaShare, member: EtaShare | undefined): number | null {
  if (!member || member.pinId !== leader.pinId) return null;
  return (member.arriveAt - leader.arriveAt) / 1000;
}

/** Members (by id) more than {@link BEHIND_AFTER_S} behind the leader, with how far behind. */
export function stragglers(
  leaderId: string,
  etas: Record<string, EtaShare>,
): { userId: string; lagS: number }[] {
  const leader = etas[leaderId];
  if (!leader) return [];
  return Object.entries(etas).flatMap(([userId, eta]) => {
    if (userId === leaderId) return [];
    const lag = convoyLag(leader, eta);
    return lag !== null && lag > BEHIND_AFTER_S ? [{ userId, lagS: lag }] : [];
  });
}

/** Where you are in a convoy: following its leader, or leading it. */
export type ConvoyStatus = {
  role: "following" | "leading";
  /** The leader (following) or whoever is furthest behind (leading). */
  otherId: string | null;
  /** Metres between you and them along the route; positive: they're ahead of you. */
  gapM: number | null;
};

/** Closer than this (m) counts as driving together. */
const TOGETHER_M = 150;

/** "Arjun is 1.2 km ahead" */
export function convoyText({ role, gapM }: ConvoyStatus, otherName: string | null): string {
  const gap = gapM === null ? null : Math.abs(gapM);
  const together = gap !== null && gap < TOGETHER_M;
  if (role === "leading") {
    if (!otherName) return "Leading · no one following yet";
    if (gap === null || together) return "Leading · everyone is with you";
    return `Leading · ${otherName} is ${formatDistance(gap)} behind`;
  }
  if (!otherName) return "Following the convoy";
  if (gap === null || gapM === null) return `Following ${otherName}`;
  if (together) return `With ${otherName}`;
  return `${otherName} is ${formatDistance(gap)} ${gapM > 0 ? "ahead" : "behind"}`;
}

/** The gap as a position (0 to 1) on a 5 km scale, never quite touching either end. */
export function convoyGapAt(gapM: number | null): number {
  return gapM === null ? 0.5 : 0.12 + 0.76 * Math.min(1, Math.abs(gapM) / 5000);
}
