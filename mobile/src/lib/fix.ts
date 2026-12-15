import type { LocationObject } from "expo-location";
import type { Fix } from "@pinpoint/core/geo/throttle";

/** Phones report "unknown" heading, speed and accuracy as -1 (iOS) as well as null. */
const known = (n: number | null) => (n !== null && Number.isFinite(n) && n >= 0 ? n : null);

export function fixFromPhone({ coords, timestamp }: LocationObject): Fix {
  const heading = known(coords.heading);
  return {
    lat: coords.latitude,
    lng: coords.longitude,
    accuracy: known(coords.accuracy),
    heading: heading === null ? null : heading % 360,
    speed: known(coords.speed),
    at: timestamp,
  };
}
