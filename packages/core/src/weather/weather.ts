import { z } from "zod";
import { distanceMeters, type LatLng } from "@pinpoint/core/geo/distance";

/** Weather along a route: a few points, each at the time you'd pass it. Data from Open-Meteo. */

export const weatherRequestSchema = z.object({
  points: z
    .array(
      z.object({
        lat: z.number().min(-90).max(90),
        lng: z.number().min(-180).max(180),
        /** When you'd be there, ms since epoch. */
        at: z.number().finite(),
      }),
    )
    .min(1)
    .max(6),
});
export type WeatherRequest = z.infer<typeof weatherRequestSchema>;

export const weatherPointSchema = z.object({
  at: z.number(),
  tempC: z.number().nullable(),
  /** Chance of rain or snow in that hour, %. */
  precipProb: z.number().nullable(),
  /** WMO weather code. */
  code: z.number().nullable(),
});
export type WeatherPoint = z.infer<typeof weatherPointSchema>;
export const weatherResponseSchema = z.object({ points: z.array(weatherPointSchema) });
export type WeatherResponse = z.infer<typeof weatherResponseSchema>;

/** Open-Meteo forecasts reach this far ahead. */
export const FORECAST_HORIZON_MS = 7 * 24 * 3600_000;

/**
 * Where to check the weather: just here for short trips; otherwise the start, the end and points in
 * between for longer ones, each with
 * the time you'd get there (assuming an even pace along the line).
 */
export function weatherSamples(
  coordinates: [number, number][],
  durationS: number,
  departAt: number,
): WeatherRequest["points"] {
  if (coordinates.length === 0) return [];
  const pts = coordinates.map(([lng, lat]) => ({ lat, lng }));
  const cumulative = [0];
  for (let i = 1; i < pts.length; i++) cumulative.push(cumulative[i - 1] + distanceMeters(pts[i - 1], pts[i]));
  const total = cumulative[cumulative.length - 1];
  const count: number = durationS >= 3 * 3600 ? 5 : durationS >= 45 * 60 ? 3 : durationS >= 20 * 60 ? 2 : 1;
  const out: WeatherRequest["points"] = [];
  for (let k = 0; k < count; k++) {
    const f = count === 1 ? 0 : k / (count - 1);
    out.push({ ...pointAt(pts, cumulative, total * f), at: Math.round(departAt + durationS * 1000 * f) });
  }
  return out;
}

function pointAt(pts: LatLng[], cumulative: number[], along: number): LatLng {
  let i = 1;
  while (i < pts.length - 1 && cumulative[i] < along) i++;
  const span = cumulative[i] - cumulative[i - 1];
  const t = span > 0 ? Math.min(1, Math.max(0, (along - cumulative[i - 1]) / span)) : 0;
  const a = pts[i - 1] ?? pts[0];
  const b = pts[i] ?? pts[0];
  return { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t };
}

/** Index of the forecast hour closest to `at` (hours as ISO strings in UTC, without "Z"). */
export function nearestHour(hours: string[], at: number): number {
  let best = -1;
  let bestDiff = Infinity;
  hours.forEach((h, i) => {
    const diff = Math.abs(Date.parse(`${h}Z`) - at);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = i;
    }
  });
  return bestDiff <= 90 * 60_000 ? best : -1;
}

export type WeatherKind = "clear" | "partly" | "cloudy" | "fog" | "drizzle" | "rain" | "snow" | "storm";

/** Groups WMO weather codes into what's worth telling a traveller. */
export function weatherKind(code: number | null): { kind: WeatherKind; label: string } {
  if (code === null) return { kind: "cloudy", label: "Unknown" };
  if (code === 0) return { kind: "clear", label: "Clear" };
  if (code <= 2) return { kind: "partly", label: "Partly cloudy" };
  if (code === 3) return { kind: "cloudy", label: "Cloudy" };
  if (code === 45 || code === 48) return { kind: "fog", label: "Fog" };
  if (code >= 51 && code <= 57) return { kind: "drizzle", label: "Drizzle" };
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return { kind: "rain", label: code >= 65 || code === 82 ? "Heavy rain" : "Rain" };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { kind: "snow", label: "Snow" };
  if (code >= 95) return { kind: "storm", label: "Thunderstorm" };
  return { kind: "cloudy", label: "Cloudy" };
}
