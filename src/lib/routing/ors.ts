import {
  NoRouteError,
  type Maneuver,
  type RouteRequest,
  type RoutingProvider,
  type TravelMode,
} from "./types";

/** OpenRouteService (free key at openrouteservice.org; 2,000 directions requests/day on the free plan). */
const ORS_URL = "https://api.openrouteservice.org/v2/directions";

const PROFILES: Record<TravelMode, string> = {
  car: "driving-car",
  walk: "foot-walking",
  bike: "cycling-regular",
};

// https://giscience.github.io/openrouteservice/api-reference/endpoints/directions/instruction-types
const TYPE_MANEUVER: Record<number, Maneuver> = {
  0: "left",
  1: "right",
  2: "sharp-left",
  3: "sharp-right",
  4: "slight-left",
  5: "slight-right",
  6: "straight",
  7: "roundabout",
  8: "roundabout",
  9: "uturn",
  10: "arrive",
  11: "depart",
  12: "slight-left",
  13: "slight-right",
};

type OrsResponse = {
  error?: { code?: number; message?: string };
  features?: {
    geometry: { coordinates: [number, number][] };
    properties: {
      summary: { distance?: number; duration?: number };
      segments: { steps: { instruction: string; distance: number; duration: number; type: number }[] }[];
    };
  }[];
};

/** ORS error codes meaning "no route between these points" rather than a failure. */
const NO_ROUTE_CODES = new Set([2009, 2010, 2099]);

export function createOrsProvider(apiKey: string): RoutingProvider {
  return {
    name: "OpenRouteService",
    async route({ from, to, mode }: RouteRequest, signal: AbortSignal) {
      const res = await fetch(`${ORS_URL}/${PROFILES[mode]}/geojson`, {
        method: "POST",
        signal,
        headers: {
          Authorization: apiKey,
          "Content-Type": "application/json",
          Accept: "application/geo+json",
        },
        body: JSON.stringify({
          coordinates: [
            [from.lng, from.lat],
            [to.lng, to.lat],
          ],
          instructions: true,
        }),
      });
      const body = (await res.json().catch(() => null)) as OrsResponse | null;
      if (body?.error?.code && NO_ROUTE_CODES.has(body.error.code))
        throw new NoRouteError(body.error.message);
      const feature = body?.features?.[0];
      if (!res.ok || !feature) {
        throw new Error(`ORS ${res.status}: ${body?.error?.message ?? "bad response"}`);
      }
      const { summary, segments } = feature.properties;
      return {
        distanceM: summary.distance ?? 0,
        durationS: summary.duration ?? 0,
        coordinates: feature.geometry.coordinates,
        steps: segments.flatMap((s) =>
          s.steps.map((step) => ({
            instruction: step.instruction,
            distanceM: step.distance,
            durationS: step.duration,
            maneuver: TYPE_MANEUVER[step.type] ?? "straight",
          })),
        ),
        provider: this.name,
      };
    },
  };
}
