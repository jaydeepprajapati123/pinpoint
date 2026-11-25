import { distanceMeters } from "@/lib/geo/distance";
import { getPlacesProvider } from "@/lib/places";
import { getRoutingProvider } from "@/lib/routing";
import { MAX_DISTANCE_M, NoRouteError } from "@/lib/routing/types";
import { getRoute, routeCacheKey } from "@/lib/server/directions-service";
import { RateLimiter, TtlCache } from "@/lib/server/memory";
import { getSignedInUserId } from "@/lib/server/session";
import { findStops } from "@/lib/stops/find";
import { stopsRequestSchema, type StopsErrorCode, type StopsResponse } from "@/lib/stops/types";

// Public Overpass servers can take 20+ seconds when busy.
export const maxDuration = 60;

const cache = new TtlCache<StopsResponse>(300, 15 * 60_000);
// Place searches hit shared public servers; keep this low.
const limiter = new RateLimiter(6, 60_000);

const fail = (error: StopsErrorCode, status: number) => Response.json({ error }, { status });

/**
 * POST /api/stops  { from, to, via?, mode, category, at: "halfway" | seconds }
 * Suggests up to 5 stops along the route, ranked by real detour time.
 */
export async function POST(request: Request) {
  const userId = await getSignedInUserId();
  if (!userId) return fail("unauthorized", 401);

  const parsed = stopsRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("invalid", 400);
  const req = parsed.data;
  const points = [req.from, ...req.via, req.to];
  const straight = points.slice(1).reduce((sum, p, i) => sum + distanceMeters(points[i], p), 0);
  if (straight > MAX_DISTANCE_M) return fail("too_far", 422);

  const key = `${routeCacheKey(req)}|${req.category}|${req.at}`;
  const cached = cache.get(key);
  if (cached) return Response.json(cached);
  if (!limiter.allow(userId)) return fail("rate_limited", 429);

  let route;
  try {
    route = (await getRoute(req)).route;
  } catch (err) {
    if (err instanceof NoRouteError) return fail("no_route", 422);
    console.error("Stops: routing failed:", err);
    return fail("unavailable", 502);
  }

  try {
    const result = await findStops(
      req,
      route,
      { routing: getRoutingProvider(), places: getPlacesProvider() },
      AbortSignal.timeout(45_000),
    );
    cache.set(key, result);
    return Response.json(result);
  } catch (err) {
    console.error("Stops: search failed:", err);
    return fail("places_unavailable", 503);
  }
}
