import type { LatLng } from "@pinpoint/core/geo/distance";
import { toPixels } from "./cluster";

/** A bubble is centred on its position; a pin stands on it. */
export type MarkerShape = "bubble" | "pin";

const BUBBLE_RADIUS = 26;
const PIN_HALF_WIDTH = 22;
const PIN_HEIGHT = 50;
/** How far below its tip a pin can still be tapped. */
const PIN_BELOW = 6;

/**
 * Which marker is under the finger. Android's map picks the first marker added whose box holds the
 * tap, transparent corners included, so a person standing at a pin would take the pin's taps or the
 * other way round. `targets` go from the topmost down; null when the tap misses every shape.
 */
export function markerAt<T extends { at: LatLng; shape: MarkerShape }>(
  tap: LatLng,
  targets: T[],
  { zoom, bearing }: { zoom: number; bearing: number },
): T | null {
  const finger = toPixels(tap, zoom);
  const turn = (bearing * Math.PI) / 180;
  const hit = targets.find(({ at, shape }) => {
    const p = toPixels(at, zoom);
    const east = finger.x - p.x;
    const south = finger.y - p.y;
    if (shape === "bubble") return Math.hypot(east, south) <= BUBBLE_RADIUS;
    // Pins stay upright when the map is turned, so this one needs screen directions.
    const right = east * Math.cos(turn) + south * Math.sin(turn);
    const down = south * Math.cos(turn) - east * Math.sin(turn);
    return Math.abs(right) <= PIN_HALF_WIDTH && down >= -PIN_HEIGHT && down <= PIN_BELOW;
  });
  return hit ?? null;
}
