import type { LatLng } from "@pinpoint/core/geo/distance";
import { STOP_CATEGORY_META, type StopCategory } from "@pinpoint/core/stops/categories";
import type { Place, PlacesProvider } from "@pinpoint/core/places/types";

/**
 * Public Overpass servers, tried in order. They're free, shared and often busy, so expect slow or
 * failed searches under load; set OVERPASS_URL to your own instance (or use a paid places API) for
 * production.
 */
export const PUBLIC_OVERPASS_URLS = [
  "https://overpass-api.de/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
];

type OverpassElement = {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
};

/** Overpass QL for places of a category within `radiusM` of a line. */
export function buildOverpassQuery(
  category: StopCategory,
  line: LatLng[],
  radiusM: number,
  limit: number,
): string {
  const coords = line.map((p) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`).join(",");
  const around = `(around:${Math.round(radiusM)},${coords})`;
  const selectors = STOP_CATEGORY_META[category].osm.map((filter) => `nwr${filter}${around};`).join("");
  return `[out:json][timeout:20];(${selectors});out center tags ${limit};`;
}

/** Turns an Overpass element into a Place, or null if it has no position or no usable name. */
export function toPlace(element: OverpassElement, category: StopCategory): Place | null {
  const lat = element.lat ?? element.center?.lat;
  const lng = element.lon ?? element.center?.lon;
  const tags = element.tags ?? {};
  if (lat === undefined || lng === undefined) return null;
  const name = tags.name || tags.brand || tags.operator || STOP_CATEGORY_META[category].unnamed;
  if (!name) return null;

  const street = [tags["addr:housenumber"], tags["addr:street"]].filter(Boolean).join(" ");
  const cuisine = tags.cuisine
    ?.split(";")
    .map((c) => c.trim().replace(/_/g, " "))
    .filter(Boolean)
    .slice(0, 3)
    .join(", ");

  return {
    id: `osm:${element.type}/${element.id}`,
    name,
    lat,
    lng,
    address: [street, tags["addr:city"]].filter(Boolean).join(", ") || null,
    openingHours: tags.opening_hours ?? null,
    detail: cuisine || null,
    website: tags.website ?? tags["contact:website"] ?? null,
  };
}

export function createOverpassProvider(urls: string[] = PUBLIC_OVERPASS_URLS): PlacesProvider {
  return {
    name: "OpenStreetMap",
    async search({ category, line, radiusM, limit }, signal) {
      const body = new URLSearchParams({ data: buildOverpassQuery(category, line, radiusM, limit) });
      let lastError: unknown;
      for (const url of urls) {
        if (signal.aborted) break;
        try {
          const res = await fetch(url, {
            method: "POST",
            body,
            signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
            headers: {
              "User-Agent": "Pinpoint/0.1 (group location sharing app)",
              Accept: "application/json",
            },
          });
          // Busy servers answer 429/502/504 with an HTML or text page; try the next one.
          if (!res.ok) throw new Error(`Overpass ${res.status} at ${url}`);
          const json = (await res.json()) as { elements?: OverpassElement[] };
          return (json.elements ?? []).map((e) => toPlace(e, category)).filter((p): p is Place => p !== null);
        } catch (err) {
          lastError = err;
        }
      }
      throw lastError ?? new Error("Overpass search aborted");
    },
  };
}
