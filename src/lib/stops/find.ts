import type { PlacesProvider } from "@pinpoint/core/places/types";
import { waypointsOf, type Route, type RoutingProvider, type TravelMode } from "@pinpoint/core/routing/types";
import { corridor, cumulativeDistances, legAt, pointAlong, targetDistance } from "./geometry";
import { preselect, rankStops } from "./rank";
import type { StopsRequest, StopsResponse } from "@pinpoint/core/stops/types";

/** How far from the route to look, by travel mode. */
const SEARCH_RADIUS_M: Record<TravelMode, number> = { car: 1000, bike: 500, walk: 300 };
/** Candidates whose real detour gets computed (one travel-time table call). */
const CANDIDATES = 20;
const RESULTS = 5;

/** Half-width of the stretch of route searched around the target: 10% of the route, 1.5–15 km. */
export function searchWindowM(totalM: number, mode: TravelMode): number {
  const min = mode === "car" ? 1500 : 500;
  return Math.min(15_000, Math.max(min, totalM * 0.1));
}

/**
 * Suggests stops along an already-computed route:
 *  1. find the target point (halfway, or N seconds in),
 *  2. search places near the route around it,
 *  3. compute each nearby candidate's real detour on the leg it falls on (one matrix call),
 *  4. rank by detour, distance from the target and known opening hours.
 */
export async function findStops(
  request: StopsRequest & { via: NonNullable<StopsRequest["via"]> },
  route: Route,
  deps: { routing: RoutingProvider; places: PlacesProvider },
  signal: AbortSignal,
): Promise<StopsResponse> {
  const line = route.coordinates;
  const cumulative = cumulativeDistances(line);
  const total = cumulative[cumulative.length - 1];
  const targetM = targetDistance(request.at, total, route.durationS);
  const target = pointAlong(line, cumulative, targetM);
  const window = searchWindowM(total, request.mode);

  const places = await deps.places.search(
    {
      category: request.category,
      line: corridor(line, cumulative, targetM - window, targetM + window),
      radiusM: SEARCH_RADIUS_M[request.mode],
      limit: 150,
    },
    signal,
  );
  const candidates = preselect(places, target, CANDIDATES);
  if (candidates.length === 0) return { target, suggestions: [], source: deps.places.name };

  // Detour on the leg the target is on: legStart → candidate → legEnd, minus legStart → legEnd.
  const waypoints = waypointsOf(request);
  const legScale =
    total /
    Math.max(
      1,
      route.legs.reduce((s, l) => s + l.distanceM, 0),
    );
  const leg = legAt(
    route.legs.map((l) => l.distanceM * legScale),
    targetM,
  );
  const points = [waypoints[leg], waypoints[leg + 1], ...candidates];
  const others = candidates.map((_, i) => i + 2);
  const durations = await deps.routing.matrix(points, [0, ...others], [1, ...others], request.mode, signal);

  const direct = durations[0][0];
  const detours = candidates.map((_, i) => {
    const toCandidate = durations[0][i + 1];
    const fromCandidate = durations[i + 1][0];
    return direct === null || toCandidate === null || fromCandidate === null
      ? null
      : toCandidate + fromCandidate - direct;
  });

  return { target, suggestions: rankStops(candidates, detours, window, RESULTS), source: deps.places.name };
}
