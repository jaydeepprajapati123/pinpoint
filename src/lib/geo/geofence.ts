import { distanceMeters, type LatLng } from "./distance";

/**
 * Arrival / departure detection for pins. Pure, so it can run on every position update and be
 * tested without a map. Uses two radii (hysteresis) so GPS jitter at the edge doesn't flap.
 */

/** Closer than this to a pin counts as arriving. */
export const ARRIVE_WITHIN_M = 60;
/** Farther than this from a pin you were at counts as leaving. */
export const LEAVE_BEYOND_M = 150;
/** Fixes vaguer than this can't tell whether someone is at a pin; they're ignored. */
export const MAX_ACCURACY_M = 100;

export type FencePerson = LatLng & { userId: string; accuracy: number | null };
export type FencePin = LatLng & { id: string };
export type FenceEvent = { userId: string; pinId: string; kind: "arrived" | "left" };

/** Whether each person is at each pin, keyed `userId:pinId`. */
export type FenceState = Record<string, boolean>;

const key = (userId: string, pinId: string) => `${userId}:${pinId}`;

/**
 * Compares new positions against the previous state. The first time a person/pin pair is seen, its
 * state is recorded silently (opening the room shouldn't announce everyone who's already there).
 * Pairs whose person or pin is gone are dropped, so they start silent again if they come back.
 */
export function updateFences(
  prev: FenceState,
  people: FencePerson[],
  pins: FencePin[],
): { next: FenceState; events: FenceEvent[] } {
  const next: FenceState = {};
  const events: FenceEvent[] = [];
  for (const person of people) {
    const usable = person.accuracy === null || person.accuracy <= MAX_ACCURACY_M;
    for (const pin of pins) {
      const k = key(person.userId, pin.id);
      const was = prev[k];
      if (!usable) {
        // Keep what we knew; a vague fix says nothing either way.
        if (was !== undefined) next[k] = was;
        continue;
      }
      const d = distanceMeters(person, pin);
      if (was === undefined) {
        next[k] = d <= ARRIVE_WITHIN_M;
      } else if (!was && d <= ARRIVE_WITHIN_M) {
        next[k] = true;
        events.push({ userId: person.userId, pinId: pin.id, kind: "arrived" });
      } else if (was && d > LEAVE_BEYOND_M) {
        next[k] = false;
        events.push({ userId: person.userId, pinId: pin.id, kind: "left" });
      } else {
        next[k] = was;
      }
    }
  }
  return { next, events };
}
