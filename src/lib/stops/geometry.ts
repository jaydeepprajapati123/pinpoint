import { distanceMeters, type LatLng } from "@pinpoint/core/geo/distance";

type Coord = [number, number]; // [lng, lat]

const toLatLng = ([lng, lat]: Coord): LatLng => ({ lat, lng });

/** Distance from the start of the line to each vertex, in metres. */
export function cumulativeDistances(line: Coord[]): number[] {
  const out = [0];
  for (let i = 1; i < line.length; i++)
    out.push(out[i - 1] + distanceMeters(toLatLng(line[i - 1]), toLatLng(line[i])));
  return out;
}

/** The point `distance` metres along the line (clamped to its ends). */
export function pointAlong(line: Coord[], cumulative: number[], distance: number): LatLng {
  const total = cumulative[cumulative.length - 1];
  const d = Math.min(Math.max(distance, 0), total);
  let i = 1;
  while (i < cumulative.length - 1 && cumulative[i] < d) i++;
  const span = cumulative[i] - cumulative[i - 1];
  const t = span > 0 ? (d - cumulative[i - 1]) / span : 0;
  const [lng1, lat1] = line[i - 1];
  const [lng2, lat2] = line[i];
  return { lat: lat1 + (lat2 - lat1) * t, lng: lng1 + (lng2 - lng1) * t };
}

/**
 * The part of the line between `from` and `to` metres, resampled to at most `maxPoints` evenly spaced
 * points (Overpass queries get slow with long coordinate lists).
 */
export function corridor(
  line: Coord[],
  cumulative: number[],
  from: number,
  to: number,
  maxPoints = 40,
): LatLng[] {
  const total = cumulative[cumulative.length - 1];
  const start = Math.max(0, from);
  const end = Math.min(total, to);
  if (end <= start) return [pointAlong(line, cumulative, start)];
  const count = Math.max(2, Math.min(maxPoints, Math.ceil((end - start) / 100) + 1));
  return Array.from({ length: count }, (_, i) =>
    pointAlong(line, cumulative, start + ((end - start) * i) / (count - 1)),
  );
}

/** Index of the leg (between consecutive waypoints) that contains `distance` metres along the route. */
export function legAt(legDistances: number[], distance: number): number {
  let acc = 0;
  for (let i = 0; i < legDistances.length; i++) {
    acc += legDistances[i];
    if (distance <= acc) return i;
  }
  return legDistances.length - 1;
}

/** Where on the route to look for a stop: "halfway", or a number of seconds into the trip. */
export type StopTarget = "halfway" | number;

/** Metres along the route matching a target, assuming even speed along the route. */
export function targetDistance(target: StopTarget, totalDistanceM: number, totalDurationS: number): number {
  if (target === "halfway" || totalDurationS <= 0) return totalDistanceM / 2;
  return Math.min(totalDistanceM, Math.max(0, (target / totalDurationS) * totalDistanceM));
}

/**
 * Shortest distance in metres from a point to a polyline (equirectangular approximation; accurate
 * enough at the few-km scale used for "is this place near the route").
 */
export function distanceToLineM(point: LatLng, line: LatLng[]): number {
  if (line.length === 1) return distanceMeters(point, line[0]);
  const mPerDegLat = 111_320;
  const mPerDegLng = 111_320 * Math.cos((point.lat * Math.PI) / 180);
  const xy = (p: LatLng) => [(p.lng - point.lng) * mPerDegLng, (p.lat - point.lat) * mPerDegLat];
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = xy(line[i - 1]);
    const [bx, by] = xy(line[i]);
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return best;
}
