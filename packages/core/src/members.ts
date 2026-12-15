import { formatDistance } from "./directions";
import { distanceMeters, type LatLng } from "./geo/distance";
import type { MemberLocation } from "./locations";

/** Within this distance (m) of a pin, a member is shown as "At <pin>". */
const AT_PLACE_M = 150;

/** Up to two letters for someone's bubble: "Priya Rao" is PR, "Priya" is PR. */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/** "At Café Mambo", "2.1 km away", "Not sharing location"… */
export function whereText({
  isMe,
  sharing,
  location,
  myPosition,
  places,
  approx,
}: {
  isMe: boolean;
  sharing: boolean;
  location: MemberLocation | undefined;
  myPosition: LatLng | null;
  places: { title: string; lat: number; lng: number }[];
  approx: boolean;
}): string {
  if (!sharing) return "Not sharing location";
  if (!location) return "Finding location…";
  const suffix = approx ? " · approximate" : "";
  if (!approx) {
    let nearest: { title: string; d: number } | null = null;
    for (const p of places) {
      const d = distanceMeters(location, p);
      if (d <= AT_PLACE_M && (!nearest || d < nearest.d)) nearest = { title: p.title, d };
    }
    if (nearest) return `At ${nearest.title}`;
  }
  if (isMe) return `Sharing your location${suffix}`;
  if (myPosition) return `${formatDistance(distanceMeters(myPosition, location))} away${suffix}`;
  return `On the map${suffix}`;
}
