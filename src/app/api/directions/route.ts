import { distanceMeters } from "@/lib/geo/distance";
import { getRoutingProvider } from "@/lib/routing";
import {
  NoRouteError,
  routeRequestSchema,
  type DirectionsErrorCode,
  type Route,
  type RouteRequest,
} from "@/lib/routing/types";
import { RateLimiter, TtlCache } from "@/lib/server/memory";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { getSupabaseServerClient } from "@/lib/supabase/server";

/** Straight-line limit; longer trips are almost certainly a mistake and expensive to route. */
const MAX_DISTANCE_M = 1_500_000;
const UPSTREAM_TIMEOUT_MS = 12_000;

const cache = new TtlCache<Route>(500, 10 * 60_000);
const limiter = new RateLimiter(20, 60_000);

const fail = (error: DirectionsErrorCode, status: number) => Response.json({ error }, { status });

/** ~11 m precision: nearby requests (GPS jitter) share a cached route. */
const cacheKey = ({ from, to, mode }: RouteRequest) =>
  [mode, from.lat, from.lng, to.lat, to.lng].map((v) => (typeof v === "number" ? v.toFixed(4) : v)).join(":");

/**
 * POST /api/directions  { from: {lat,lng}, to: {lat,lng}, mode: "car" | "walk" | "bike" }
 * Signed-in users only; keeps routing keys on the server.
 */
export async function POST(request: Request) {
  if (!isSupabaseConfigured) return fail("unauthorized", 401);
  const supabase = await getSupabaseServerClient();
  const { data: auth } = await supabase.auth.getClaims();
  const userId = auth?.claims?.sub;
  if (!userId) return fail("unauthorized", 401);

  const parsed = routeRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("invalid", 400);
  const req = parsed.data;
  if (distanceMeters(req.from, req.to) > MAX_DISTANCE_M) return fail("too_far", 422);

  const key = cacheKey(req);
  const cached = cache.get(key);
  if (cached) return Response.json(cached);

  if (!limiter.allow(userId)) return fail("rate_limited", 429);

  try {
    const route = await getRoutingProvider().route(req, AbortSignal.timeout(UPSTREAM_TIMEOUT_MS));
    cache.set(key, route);
    return Response.json(route);
  } catch (err) {
    if (err instanceof NoRouteError) return fail("no_route", 422);
    console.error("Directions provider failed:", err);
    return fail("unavailable", 502);
  }
}
