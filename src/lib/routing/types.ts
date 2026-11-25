import { z } from "zod";

export const TRAVEL_MODES = ["car", "walk", "bike"] as const;
export type TravelMode = (typeof TRAVEL_MODES)[number];

/** Simplified maneuver, enough to pick an arrow icon. */
export const MANEUVERS = [
  "depart",
  "arrive",
  "straight",
  "left",
  "right",
  "slight-left",
  "slight-right",
  "sharp-left",
  "sharp-right",
  "uturn",
  "roundabout",
] as const;
export type Maneuver = (typeof MANEUVERS)[number];

const point = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });

export const routeRequestSchema = z.object({
  from: point,
  to: point,
  mode: z.enum(TRAVEL_MODES),
});
export type RouteRequest = z.infer<typeof routeRequestSchema>;

export const routeStepSchema = z.object({
  instruction: z.string(),
  distanceM: z.number(),
  durationS: z.number(),
  maneuver: z.enum(MANEUVERS),
});
export type RouteStep = z.infer<typeof routeStepSchema>;

export const routeSchema = z.object({
  distanceM: z.number(),
  durationS: z.number(),
  /** GeoJSON LineString coordinates: [lng, lat]. */
  coordinates: z.array(z.tuple([z.number(), z.number()])).min(2),
  steps: z.array(routeStepSchema),
  /** Which provider answered (shown in the attribution). */
  provider: z.string(),
});
export type Route = z.infer<typeof routeSchema>;

/** Error codes returned by /api/directions. */
export type DirectionsErrorCode =
  "unauthorized" | "invalid" | "rate_limited" | "too_far" | "no_route" | "unavailable";

/** Thrown by providers when the request is fine but no route exists (e.g. across an ocean). */
export class NoRouteError extends Error {
  constructor(message = "No route found") {
    super(message);
    this.name = "NoRouteError";
  }
}

export interface RoutingProvider {
  readonly name: string;
  route(request: RouteRequest, signal: AbortSignal): Promise<Route>;
}
