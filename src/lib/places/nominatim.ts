import { distanceToLineM } from "@/lib/stops/geometry";
import { STOP_CATEGORY_META } from "@pinpoint/core/stops/categories";
import type { Place, PlaceSearch, PlacesProvider } from "@pinpoint/core/places/types";

/**
 * The public Nominatim server (openstreetmap.org). Fair use only: at most 1 request per second, an
 * identifying User-Agent, results cached (we cache /api/stops responses). Self-host for production.
 */
export const PUBLIC_NOMINATIM_URL = "https://nominatim.openstreetmap.org";
const MIN_GAP_MS = 1100;

type NominatimResult = {
  osm_type: "node" | "way" | "relation";
  osm_id: number;
  lat: string;
  lon: string;
  name?: string;
  category: string;
  type: string;
  address?: Record<string, string>;
  extratags?: Record<string, string> | null;
};

/** Bounding box of the search line, grown by `marginM`: [minLng, minLat, maxLng, maxLat]. */
export function searchBox(line: PlaceSearch["line"], marginM: number): [number, number, number, number] {
  const lats = line.map((p) => p.lat);
  const lngs = line.map((p) => p.lng);
  const dLat = marginM / 111_320;
  const midLat = (Math.min(...lats) + Math.max(...lats)) / 2;
  const dLng = marginM / (111_320 * Math.cos((midLat * Math.PI) / 180));
  return [
    Math.min(...lngs) - dLng,
    Math.min(...lats) - dLat,
    Math.max(...lngs) + dLng,
    Math.max(...lats) + dLat,
  ];
}

/** Keeps results of the right OSM type within `radiusM` of the line, as Places. */
export function nominatimPlaces(results: NominatimResult[], query: PlaceSearch): Place[] {
  const { types, q } = STOP_CATEGORY_META[query.category].nominatim;
  const fallbackName = STOP_CATEGORY_META[query.category].unnamed;
  return results.flatMap((r) => {
    if (!types.includes(`${r.category}/${r.type}`)) return [];
    if (r.category === "amenity" && r.type === "bank" && r.extratags?.atm !== "yes") return [];
    const lat = Number(r.lat);
    const lng = Number(r.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return [];
    if (distanceToLineM({ lat, lng }, query.line) > query.radiusM) return [];
    const name = r.name || r.extratags?.brand || fallbackName;
    if (!name) return [];
    const a = r.address ?? {};
    const street = [a.house_number, a.road].filter(Boolean).join(" ");
    const cuisine = r.extratags?.cuisine
      ?.split(";")
      .map((c) => c.trim().replace(/_/g, " "))
      .slice(0, 3)
      .join(", ");
    return [
      {
        id: `osm:${r.osm_type}/${r.osm_id}`,
        name,
        lat,
        lng,
        address: [street, a.city ?? a.town ?? a.village].filter(Boolean).join(", ") || null,
        openingHours: r.extratags?.opening_hours ?? null,
        detail: cuisine || (q === "restaurant" && r.type === "fast_food" ? "fast food" : null),
        website: r.extratags?.website ?? null,
      },
    ];
  });
}

let lastRequestAt = 0;
let queue: Promise<void> = Promise.resolve();

/** Spaces requests to this server at least MIN_GAP_MS apart (per server instance). */
function throttle(): Promise<void> {
  const turn = queue.then(async () => {
    const wait = lastRequestAt + MIN_GAP_MS - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastRequestAt = Date.now();
  });
  queue = turn.catch(() => {});
  return turn;
}

export function createNominatimProvider(baseUrl = PUBLIC_NOMINATIM_URL): PlacesProvider {
  return {
    name: "OpenStreetMap (Nominatim)",
    async search(query, signal) {
      const [minLng, minLat, maxLng, maxLat] = searchBox(query.line, query.radiusM);
      const params = new URLSearchParams({
        q: STOP_CATEGORY_META[query.category].nominatim.q,
        format: "jsonv2",
        viewbox: [minLng, maxLat, maxLng, minLat].map((v) => v.toFixed(5)).join(","),
        bounded: "1",
        limit: "40",
        extratags: "1",
        addressdetails: "1",
      });
      await throttle();
      const res = await fetch(`${baseUrl}/search?${params}`, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
        headers: { "User-Agent": "Pinpoint/0.1 (group location sharing app)", Accept: "application/json" },
      });
      if (!res.ok) throw new Error(`Nominatim ${res.status}`);
      return nominatimPlaces((await res.json()) as NominatimResult[], query);
    },
  };
}
