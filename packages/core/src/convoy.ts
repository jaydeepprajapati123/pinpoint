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
