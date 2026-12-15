import "server-only";
import { createFallbackPlacesProvider } from "./fallback";
import { createNominatimProvider, PUBLIC_NOMINATIM_URL } from "./nominatim";
import { createOverpassProvider, PUBLIC_OVERPASS_URLS } from "./overpass";
import type { PlacesProvider } from "@pinpoint/core/places/types";

let provider: PlacesProvider | undefined;

const list = (value: string | undefined) =>
  value
    ?.split(",")
    .map((u) => u.trim())
    .filter(Boolean);

/**
 * Places for stop suggestions, all OpenStreetMap data. Nominatim answers first (fast); if it finds
 * fewer than 3 places near the route, Overpass is tried (thorough, but the public servers are often
 * busy). Server env vars:
 *   NOMINATIM_URL  → your own Nominatim (default: nominatim.openstreetmap.org, fair use only)
 *   OVERPASS_URL   → your own Overpass instance(s), comma-separated (default: public servers)
 */
export function getPlacesProvider(): PlacesProvider {
  if (!provider) {
    const overpass = list(process.env.OVERPASS_URL);
    provider = createFallbackPlacesProvider([
      createNominatimProvider(process.env.NOMINATIM_URL || PUBLIC_NOMINATIM_URL),
      createOverpassProvider(overpass?.length ? overpass : PUBLIC_OVERPASS_URLS),
    ]);
  }
  return provider;
}
