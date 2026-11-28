import type { Fix } from "./throttle";

/** Size of the grid cells an approximate position snaps to, metres. */
export const APPROX_CELL_M = 500;
const M_PER_DEG_LAT = 111_320;

/**
 * Blurs a fix to the centre of a ~500 m grid cell, on this device, before it is sent. Snapping to a
 * fixed grid (rather than adding random noise) means repeated updates can't be averaged back to the
 * real spot: everyone in the same cell sends exactly the same point. Heading and speed are dropped.
 */
export function approximateFix(fix: Fix): Fix {
  const latStep = APPROX_CELL_M / M_PER_DEG_LAT;
  const lat = (Math.floor(fix.lat / latStep) + 0.5) * latStep;
  const lngStep = APPROX_CELL_M / (M_PER_DEG_LAT * Math.max(0.01, Math.cos((lat * Math.PI) / 180)));
  const lng = (Math.floor(fix.lng / lngStep) + 0.5) * lngStep;
  return {
    lat: Math.min(90, Math.max(-90, lat)),
    lng: ((((lng + 180) % 360) + 360) % 360) - 180,
    accuracy: APPROX_CELL_M,
    heading: null,
    speed: null,
    at: fix.at,
  };
}

const key = (roomId: string) => `pinpoint:approximate:${roomId}`;

export function loadApproximate(roomId: string): boolean {
  try {
    return window.localStorage.getItem(key(roomId)) === "1";
  } catch {
    return false;
  }
}

export function saveApproximate(roomId: string, on: boolean) {
  try {
    if (on) window.localStorage.setItem(key(roomId), "1");
    else window.localStorage.removeItem(key(roomId));
  } catch {}
}
