import { z } from "zod";
import { distanceMeters, type LatLng } from "@pinpoint/core/geo/distance";
import { MAX_VIA, pointSchema, TRAVEL_MODES } from "@pinpoint/core/routing/types";

/**
 * Everyone's way to the meetup. People who start near each other get one shared trip (the first
 * person passes by the others, then they go on together) when that barely costs anyone extra time.
 */

/** Two people further apart than this (metres, straight line) never share a trip. */
export const NEARBY_M = 1_000;
/** First person plus the stops a route can have. */
export const MAX_TOGETHER = MAX_VIA + 1;
/** Sharing may make anyone's trip longer by 5 minutes, or by a quarter on longer trips. */
const maxExtraS = (directS: number) => Math.max(5 * 60, directS * 0.25);

export const meetupTripsRequestSchema = z.object({
  to: pointSchema,
  people: z.array(pointSchema).min(1).max(20),
  mode: z.enum(TRAVEL_MODES),
});
export type MeetupTripsRequest = z.infer<typeof meetupTripsRequestSchema>;

const legSchema = z.object({ distanceM: z.number(), durationS: z.number() });

/** People are identified by their index in the request, so no user ids leave the app. */
export const meetupTripSchema = z.object({
  /** In pick-up order: the first one sets off, the others join on the way. One entry: travels alone. */
  people: z.array(z.number().int().nonnegative()).min(1),
  distanceM: z.number(),
  durationS: z.number(),
  /** GeoJSON LineString coordinates: [lng, lat]. */
  coordinates: z.array(z.tuple([z.number(), z.number()])).min(2),
  /** One leg per person: to the next pick-up, or to the meetup. */
  legs: z.array(legSchema).min(1),
});
export type MeetupTrip = z.infer<typeof meetupTripSchema>;

export const meetupTripsResponseSchema = z.object({
  trips: z.array(meetupTripSchema),
  /** People no route could be found for. */
  missing: z.array(z.number().int().nonnegative()),
  /** False when we couldn't work out who could travel together, so everyone got their own trip. */
  sharingChecked: z.boolean(),
});
export type MeetupTripsResponse = z.infer<typeof meetupTripsResponseSchema>;

/** Seconds from each person (row) to each person and, in the last column, the meetup. */
export type TravelTimes = (number | null)[][];

/** Close together, and clearly closer to each other than to where they're going. */
function nearby(a: LatLng, b: LatLng, to: LatLng): boolean {
  const apart = distanceMeters(a, b);
  return apart <= NEARBY_M && apart <= Math.min(distanceMeters(a, to), distanceMeters(b, to)) / 2;
}

function permutations(items: number[]): number[][] {
  if (items.length <= 1) return [items];
  return items.flatMap((first, i) =>
    permutations([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [first, ...rest]),
  );
}

/** The quickest pick-up order for a group, or null if it can't be travelled. */
function quickestOrder(group: number[], times: TravelTimes): { order: number[]; totalS: number } | null {
  let best: { order: number[]; totalS: number } | null = null;
  for (const order of permutations(group)) {
    let totalS: number | null = 0;
    for (let i = 0; i < order.length && totalS !== null; i++) {
      const next = i + 1 < order.length ? order[i + 1] : times.length;
      const leg: number | null = times[order[i]]?.[next] ?? null;
      totalS = leg === null ? null : totalS + leg;
    }
    if (totalS !== null && (!best || totalS < best.totalS)) best = { order, totalS };
  }
  return best;
}

/** Splits people into trips; each trip lists its people in pick-up order. */
export function planTrips(people: LatLng[], to: LatLng, times: TravelTimes): number[][] {
  const groupOf = people.map((_, i) => [i]);
  const pairs = people
    .flatMap((a, i) => people.slice(i + 1).map((b, k) => ({ i, j: i + 1 + k, apart: distanceMeters(a, b) })))
    .filter(({ i, j }) => nearby(people[i], people[j], to))
    .sort((x, y) => x.apart - y.apart);

  for (const { i, j } of pairs) {
    const a = groupOf[i];
    const b = groupOf[j];
    if (a === b || a.length + b.length > MAX_TOGETHER) continue;
    if (!a.every((p) => b.every((q) => nearby(people[p], people[q], to)))) continue;
    const merged = quickestOrder([...a, ...b], times);
    if (!merged) continue;
    const worthIt = merged.order.every((p) => {
      const directS = times[p][people.length];
      return directS !== null && merged.totalS <= directS + maxExtraS(directS);
    });
    if (worthIt) for (const p of merged.order) groupOf[p] = merged.order;
  }
  return [...new Set(groupOf)];
}
