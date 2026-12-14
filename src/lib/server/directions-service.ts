import "server-only";
import { getRoutingProvider } from "@/lib/routing";
import { routeRequestSchema, type Route, type RouteRequest } from "@pinpoint/core/routing/types";
import { TtlCache } from "./memory";

const UPSTREAM_TIMEOUT_MS = 12_000;
const routeCache = new TtlCache<Route>(500, 10 * 60_000);

/** ~11 m precision: nearby requests (GPS jitter) share a cached route. */
export function routeCacheKey(request: RouteRequest): string {
  const { from, to, via, mode } = routeRequestSchema.parse(request);
  const pts = [from, ...via, to].map((p) => `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`).join(";");
  return `${mode}:${pts}`;
}

/** Cached route lookup shared by /api/directions and /api/stops. */
export async function getRoute(request: RouteRequest): Promise<{ route: Route; cached: boolean }> {
  const key = routeCacheKey(request);
  const hit = routeCache.get(key);
  if (hit) return { route: hit, cached: true };
  const route = await getRoutingProvider().route(request, AbortSignal.timeout(UPSTREAM_TIMEOUT_MS));
  routeCache.set(key, route);
  return { route, cached: false };
}

export function isRouteCached(request: RouteRequest): boolean {
  return routeCache.get(routeCacheKey(request)) !== undefined;
}
