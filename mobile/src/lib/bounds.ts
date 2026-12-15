import type { LngLatBounds } from "@maplibre/maplibre-react-native";
import { destination, type LatLng } from "@pinpoint/core/geo/distance";

/** [longitude, latitude] pairs, the way routes come. */
export type Line = [number, number][];

/** The box around these positions. Routes can have tens of thousands, too many to pass as arguments. */
export function lineBounds(line: Line): LngLatBounds {
  let [west, south, east, north] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [lng, lat] of line) {
    west = Math.min(west, lng);
    south = Math.min(south, lat);
    east = Math.max(east, lng);
    north = Math.max(north, lat);
  }
  return [west, south, east, north];
}

export const toLine = (points: LatLng[]): Line => points.map((p) => [p.lng, p.lat]);

/** The middle of the box around these positions. */
export function centerOf(line: Line): LatLng {
  const [west, south, east, north] = lineBounds(line);
  return { lat: (south + north) / 2, lng: (west + east) / 2 };
}

/**
 * The box to show these positions in, at least `minWidth` metres wide: the camera has no zoom limit of
 * its own, and a box without any size would break it.
 */
export function frameOf(line: Line, minWidth: number): LngLatBounds {
  const center = centerOf(line);
  const edges = [0, 90, 180, 270].map((bearing) => destination(center, bearing, minWidth / 2));
  return lineBounds([...line, ...toLine(edges)]);
}
