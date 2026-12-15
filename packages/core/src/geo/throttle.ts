import { distanceMeters, type LatLng } from "./distance";

export type Fix = LatLng & {
  /** Radius of 68% confidence, metres. */
  accuracy: number | null;
  /** Degrees clockwise from north; null when unknown or not moving. */
  heading: number | null;
  /** Metres per second; null when unknown. */
  speed: number | null;
  /** When the fix was taken (ms since epoch). */
  at: number;
};

export const SEND_POLICY = {
  /** Never send more often than this. The database also drops updates under 1 s apart. */
  minIntervalMs: 3_000,
  /** Send when moved at least this far... */
  minMoveM: 10,
  /** ...or when accuracy improved by this much (the circle visibly shrinks)... */
  accuracyGainM: 20,
  /** ...or at least this often while standing still, so others can see you're still live. */
  heartbeatMs: 15_000,
};

/** Decides whether a new GPS fix is worth sending to the room. */
export function shouldSend(last: Fix | null, next: Fix, policy = SEND_POLICY): boolean {
  if (!last) return true;
  const elapsed = next.at - last.at;
  if (elapsed < policy.minIntervalMs) return false;
  if (elapsed >= policy.heartbeatMs) return true;
  if (distanceMeters(last, next) >= policy.minMoveM) return true;
  if (last.accuracy !== null && next.accuracy !== null && last.accuracy - next.accuracy >= policy.accuracyGainM) {
    return true;
  }
  return false;
}

/** Converts a browser GeolocationPosition into a Fix, dropping NaN / out-of-range values. */
export function toFix(position: GeolocationPosition): Fix {
  const { latitude, longitude, accuracy, heading, speed } = position.coords;
  const finite = (n: number | null) => (n !== null && Number.isFinite(n) ? n : null);
  const h = finite(heading);
  const s = finite(speed);
  return {
    lat: latitude,
    lng: longitude,
    accuracy: finite(accuracy) !== null ? Math.max(0, accuracy) : null,
    heading: h !== null ? ((h % 360) + 360) % 360 : null,
    speed: s !== null ? Math.max(0, s) : null,
    at: position.timestamp || Date.now(),
  };
}
