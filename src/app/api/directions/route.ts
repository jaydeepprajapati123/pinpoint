import { distanceMeters } from "@pinpoint/core/geo/distance";
import {
  MAX_DISTANCE_M,
  NoRouteError,
  routeRequestSchema,
  waypointsOf,
  type DirectionsErrorCode,
} from "@pinpoint/core/routing/types";
import { getRoute, isRouteCached } from "@/lib/server/directions-service";
import { allowRequest } from "@/lib/server/rate-limit";
import { getServerSession } from "@/lib/server/session";

/** Route requests per user per minute (cached answers don't count). */
const LIMIT_PER_MINUTE = 20;

const fail = (error: DirectionsErrorCode, status: number) => Response.json({ error }, { status });

/** Sum of straight-line hops between waypoints. */
const straightLineM = (points: { lat: number; lng: number }[]) =>
  points.slice(1).reduce((sum, p, i) => sum + distanceMeters(points[i], p), 0);

/**
 * POST /api/directions  { from, to, via?: [...], mode: "car" | "walk" | "bike" }
 * Signed-in users only; keeps routing keys on the server.
 */
export async function POST(request: Request) {
  const session = await getServerSession();
  if (!session) return fail("unauthorized", 401);

  const parsed = routeRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("invalid", 400);
  const req = parsed.data;
  if (straightLineM(waypointsOf(req)) > MAX_DISTANCE_M) return fail("too_far", 422);

  if (!isRouteCached(req) && !(await allowRequest(session, "directions", LIMIT_PER_MINUTE, 60))) {
    return fail("rate_limited", 429);
  }

  try {
    return Response.json((await getRoute(req)).route);
  } catch (err) {
    if (err instanceof NoRouteError) return fail("no_route", 422);
    console.error("Directions provider failed:", err);
    return fail("unavailable", 502);
  }
}
