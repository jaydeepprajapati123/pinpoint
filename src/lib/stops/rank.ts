import { distanceMeters, type LatLng } from "@pinpoint/core/geo/distance";
import type { Place } from "@pinpoint/core/places/types";
import type { StopSuggestion } from "@pinpoint/core/stops/types";

export type Candidate = Place & { distanceFromTargetM: number };

/**
 * The `count` places nearest the target, without near-duplicates (OSM sometimes maps the same place
 * as both a point and a building outline).
 */
export function preselect(places: Place[], target: LatLng, count: number): Candidate[] {
  const seen = new Set<string>();
  return places
    .map((p) => ({ ...p, distanceFromTargetM: distanceMeters(target, p) }))
    .sort((a, b) => a.distanceFromTargetM - b.distanceFromTargetM)
    .filter((p) => {
      const key = `${p.name.toLowerCase()}@${p.lat.toFixed(3)},${p.lng.toFixed(3)}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, count);
}

/** Being this far (relative to the search window) from the chosen spot costs 5 minutes of score. */
const DISTANCE_PENALTY_S = 300;
/** Places with known opening hours are more likely to be real and open. */
const HOURS_BONUS_S = 60;

/**
 * Ranks candidates by an "effective detour" in seconds: the real extra travel time, plus a penalty
 * for straying from the chosen spot, minus a small bonus for known opening hours. Lower is better.
 * OpenStreetMap has no ratings, so popularity isn't part of the score.
 */
export function rankStops(
  candidates: Candidate[],
  detoursS: (number | null)[],
  windowM: number,
  limit: number,
): StopSuggestion[] {
  return candidates
    .map((c, i) => ({ c, detour: detoursS[i] }))
    .filter((x): x is { c: Candidate; detour: number } => x.detour !== null && Number.isFinite(x.detour))
    .map(({ c, detour }) => {
      const detourS = Math.max(0, detour);
      const score =
        detourS +
        DISTANCE_PENALTY_S * (c.distanceFromTargetM / Math.max(windowM, 1)) -
        (c.openingHours ? HOURS_BONUS_S : 0);
      return { suggestion: { ...c, detourS }, score };
    })
    .sort((a, b) => a.score - b.score)
    .slice(0, limit)
    .map((x) => x.suggestion);
}
