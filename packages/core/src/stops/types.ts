import { z } from "zod";
import { MAX_VIA, pointSchema, TRAVEL_MODES, type DirectionsErrorCode } from "@pinpoint/core/routing/types";
import { STOP_CATEGORIES } from "./categories";

export const stopsRequestSchema = z.object({
  from: pointSchema,
  to: pointSchema,
  via: z.array(pointSchema).max(MAX_VIA).default([]),
  mode: z.enum(TRAVEL_MODES),
  category: z.enum(STOP_CATEGORIES),
  /** "halfway", or seconds into the trip. */
  at: z.union([
    z.literal("halfway"),
    z
      .number()
      .int()
      .min(60)
      .max(48 * 3600),
  ]),
});
export type StopsRequest = z.input<typeof stopsRequestSchema>;

export const stopSuggestionSchema = z.object({
  id: z.string(),
  name: z.string(),
  lat: z.number(),
  lng: z.number(),
  address: z.string().nullable(),
  openingHours: z.string().nullable(),
  detail: z.string().nullable(),
  website: z.string().nullable(),
  /** Extra travel time compared with the route without this stop. */
  detourS: z.number(),
  /** Straight-line distance from the point on the route we searched around. */
  distanceFromTargetM: z.number(),
});
export type StopSuggestion = z.infer<typeof stopSuggestionSchema>;

export const stopsResponseSchema = z.object({
  /** The point on the route the search centred on. */
  target: pointSchema,
  suggestions: z.array(stopSuggestionSchema),
  /** Who supplied the place data (for attribution). */
  source: z.string(),
});
export type StopsResponse = z.infer<typeof stopsResponseSchema>;

export type StopsErrorCode = DirectionsErrorCode | "places_unavailable";
