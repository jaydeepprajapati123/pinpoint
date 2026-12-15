import type { LatLng } from "@pinpoint/core/geo/distance";

/** Markers closer than this on screen merge into one. */
const CLUSTER_PX = 44;
/** From this zoom up, everyone gets their own marker even if they overlap. */
export const NO_CLUSTER_ZOOM = 18;
/** Width of the whole world at zoom 0, in MapLibre's screen units. */
const WORLD_PX = 512;

/** Where a position falls on the flat world map at this zoom (Web Mercator). */
export function toPixels({ lat, lng }: LatLng, zoom: number) {
  const size = WORLD_PX * 2 ** zoom;
  const sin = Math.sin((lat * Math.PI) / 180);
  return {
    x: ((lng + 180) / 360) * size,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * size,
  };
}

/**
 * Groups items whose markers would overlap. Worked out from the zoom alone, because asking the native
 * map where each marker is takes a round trip per marker. `standsAlone` items are never grouped.
 */
export function groupNearby<T>(
  items: T[],
  zoom: number,
  positionOf: (item: T) => LatLng,
  standsAlone: (item: T) => boolean,
): T[][] {
  if (zoom >= NO_CLUSTER_ZOOM) return items.map((item) => [item]);
  const groups: { x: number; y: number; items: T[] }[] = [];
  const alone: T[][] = [];
  for (const item of items) {
    if (standsAlone(item)) {
      alone.push([item]);
      continue;
    }
    const { x, y } = toPixels(positionOf(item), zoom);
    const near = groups.find((g) => Math.hypot(g.x - x, g.y - y) < CLUSTER_PX);
    if (near) near.items.push(item);
    else groups.push({ x, y, items: [item] });
  }
  return [...groups.map((g) => g.items), ...alone];
}
