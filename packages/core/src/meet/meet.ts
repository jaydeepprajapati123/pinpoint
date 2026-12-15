import { z } from "zod";
import { distanceMeters, type LatLng } from "@pinpoint/core/geo/distance";
import type { Place } from "@pinpoint/core/places/types";

/**
 * "Fair" meeting points: places that keep the longest trip anyone has to make as short as possible.
 * Distances are straight-line; good enough to choose between cafés, and needs no routing calls.
 */

export const MEET_CATEGORIES = ["coffee", "food"] as const;
export type MeetCategory = (typeof MEET_CATEGORIES)[number];

const latLng = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });

export const meetRequestSchema = z.object({
  points: z.array(latLng).min(2).max(20),
  category: z.enum(MEET_CATEGORIES),
});
export type MeetRequest = z.infer<typeof meetRequestSchema>;

export const meetPlaceSchema = z.object({
  id: z.string(),
  name: z.string(),
  lat: z.number(),
  lng: z.number(),
  address: z.string().nullable(),
  detail: z.string().nullable(),
  /** Farthest anyone is from it, metres. */
  maxM: z.number(),
  /** Distance from each requested point, in request order. */
  distancesM: z.array(z.number()),
});
export type MeetPlace = z.infer<typeof meetPlaceSchema>;

export const meetResponseSchema = z.object({
  center: latLng,
  /** Farthest anyone is from the centre, metres. */
  radiusM: z.number(),
  places: z.array(meetPlaceSchema),
});
export type MeetResponse = z.infer<typeof meetResponseSchema>;

export type MeetErrorCode = "unauthorized" | "invalid" | "rate_limited" | "too_far" | "places_unavailable";

/** Groups spread wider than this (km across) aren't a "meet up" anymore. */
export const MAX_SPREAD_M = 300_000;

/**
 * Centre of (roughly) the smallest circle around all points: the spot that minimises the longest
 * straight-line trip. Bădoiu–Clarkson iteration on a local flat projection; within ~1% (usually far better) after 1000 steps.
 */
export function minimaxCenter(points: LatLng[]): { center: LatLng; radiusM: number } {
  const refLat = points.reduce((s, p) => s + p.lat, 0) / points.length;
  const kx = Math.cos((refLat * Math.PI) / 180);
  const xy = points.map((p) => [p.lng * kx, p.lat] as const);
  let cx = xy[0][0];
  let cy = xy[0][1];
  for (let i = 1; i <= 1000; i++) {
    let far = xy[0];
    let best = -1;
    for (const p of xy) {
      const d = (p[0] - cx) ** 2 + (p[1] - cy) ** 2;
      if (d > best) {
        best = d;
        far = p;
      }
    }
    cx += (far[0] - cx) / (i + 1);
    cy += (far[1] - cy) / (i + 1);
  }
  const center = { lat: cy, lng: cx / kx };
  return { center, radiusM: Math.max(...points.map((p) => distanceMeters(center, p))) };
}

/** Search radius around the centre: wide enough to find something, tight enough to stay fair. */
export function meetSearchRadius(radiusM: number): number {
  return Math.round(Math.min(5_000, Math.max(800, radiusM * 0.35)));
}

/** Places ranked by the longest trip (then the total), best first. */
export function rankMeetingPlaces(places: Place[], points: LatLng[], limit = 5): MeetPlace[] {
  return places
    .map((p) => {
      const distancesM = points.map((pt) => Math.round(distanceMeters(pt, p)));
      return {
        id: p.id,
        name: p.name,
        lat: p.lat,
        lng: p.lng,
        address: p.address,
        detail: p.detail,
        maxM: Math.max(...distancesM),
        distancesM,
        sum: distancesM.reduce((s, d) => s + d, 0),
      };
    })
    .sort((a, b) => a.maxM - b.maxM || a.sum - b.sum)
    .slice(0, limit)
    .map(({ id, name, lat, lng, address, detail, maxM, distancesM }) => ({
      id,
      name,
      lat,
      lng,
      address,
      detail,
      maxM,
      distancesM,
    }));
}
