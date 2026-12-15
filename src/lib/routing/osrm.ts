import {
  NoRouteError,
  waypointsOf,
  type Maneuver,
  type Point,
  type RouteRequest,
  type RouteStep,
  type RoutingProvider,
  type TravelMode,
} from "@pinpoint/core/routing/types";

/**
 * OSRM, by default the FOSSGIS servers that openstreetmap.org uses (free, no key, fair-use only).
 * Use your own OSRM server or OpenRouteService for production traffic.
 */
export const FOSSGIS_OSRM_URL = "https://routing.openstreetmap.de";

const PROFILES: Record<TravelMode, string> = {
  car: "routed-car/{service}/v1/driving",
  walk: "routed-foot/{service}/v1/foot",
  bike: "routed-bike/{service}/v1/bike",
};

const servicePath = (mode: TravelMode, service: "route" | "table") => PROFILES[mode].replace("{service}", service);
const coordList = (points: Point[]) => points.map((p) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(";");
const HEADERS = { "User-Agent": "Pinpoint/0.1 (group location sharing app)" };

/** Pauses before trying again when the server says we're asking too fast. */
const RETRY_AFTER_MS = [1_000, 2_500];

/** The public servers answer 429 to short bursts (e.g. a whole room asking at once); wait those out. */
async function fetchOsrm(url: string, signal: AbortSignal): Promise<Response> {
  for (const pause of RETRY_AFTER_MS) {
    const res = await fetch(url, { signal, headers: HEADERS });
    if (res.status !== 429) return res;
    await new Promise((resolve) => setTimeout(resolve, pause + Math.random() * 500));
  }
  return fetch(url, { signal, headers: HEADERS });
}

type OsrmStep = {
  distance: number;
  duration: number;
  name?: string;
  ref?: string;
  maneuver: { type: string; modifier?: string; exit?: number; bearing_after?: number };
};

type OsrmResponse = {
  code: string;
  message?: string;
  routes?: {
    distance: number;
    duration: number;
    geometry: { coordinates: [number, number][] };
    legs: { distance: number; duration: number; steps: OsrmStep[] }[];
  }[];
};

export function createOsrmProvider(baseUrl = FOSSGIS_OSRM_URL): RoutingProvider {
  return {
    name: baseUrl === FOSSGIS_OSRM_URL ? "OSRM (FOSSGIS)" : "OSRM",
    async route(request: RouteRequest, signal: AbortSignal) {
      const url = `${baseUrl}/${servicePath(request.mode, "route")}/${coordList(waypointsOf(request))}?overview=full&geometries=geojson&steps=true`;
      const res = await fetchOsrm(url, signal);
      const body = (await res.json().catch(() => null)) as OsrmResponse | null;
      if (body?.code === "NoRoute" || body?.code === "NoSegment") throw new NoRouteError(body.message);
      if (!res.ok || !body || body.code !== "Ok" || !body.routes?.[0]) {
        throw new Error(`OSRM ${res.status}: ${body?.code ?? "bad response"} ${body?.message ?? ""}`.trim());
      }
      const route = body.routes[0];
      return {
        distanceM: route.distance,
        durationS: route.duration,
        coordinates: route.geometry.coordinates,
        steps: route.legs.flatMap((leg) => leg.steps).map(toStep),
        legs: route.legs.map((leg) => ({ distanceM: leg.distance, durationS: leg.duration })),
        provider: this.name,
      };
    },

    async matrix(points, sources, destinations, mode, signal) {
      const url = `${baseUrl}/${servicePath(mode, "table")}/${coordList(points)}?sources=${sources.join(";")}&destinations=${destinations.join(";")}&annotations=duration`;
      const res = await fetchOsrm(url, signal);
      const body = (await res.json().catch(() => null)) as { code?: string; durations?: (number | null)[][] } | null;
      if (!res.ok || body?.code !== "Ok" || !body.durations) {
        throw new Error(`OSRM table ${res.status}: ${body?.code ?? "bad response"}`);
      }
      return body.durations;
    },
  };
}

function toStep(step: OsrmStep): RouteStep {
  return {
    instruction: osrmInstruction(step),
    distanceM: step.distance,
    durationS: step.duration,
    maneuver: osrmManeuver(step.maneuver),
  };
}

const MODIFIER_MANEUVER: Record<string, Maneuver> = {
  uturn: "uturn",
  "sharp left": "sharp-left",
  left: "left",
  "slight left": "slight-left",
  straight: "straight",
  "slight right": "slight-right",
  right: "right",
  "sharp right": "sharp-right",
};

export function osrmManeuver({ type, modifier }: OsrmStep["maneuver"]): Maneuver {
  if (type === "depart") return "depart";
  if (type === "arrive") return "arrive";
  if (type === "roundabout" || type === "rotary" || type === "roundabout turn") return "roundabout";
  return (modifier && MODIFIER_MANEUVER[modifier]) || "straight";
}

const TURN_PHRASE: Record<string, string> = {
  uturn: "Make a U-turn",
  "sharp left": "Turn sharp left",
  left: "Turn left",
  "slight left": "Bear left",
  straight: "Go straight",
  "slight right": "Bear right",
  right: "Turn right",
  "sharp right": "Turn sharp right",
};

const COMPASS = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"];

function ordinal(n: number): string {
  const suffix = n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${suffix}`;
}

/** OSRM returns maneuvers, not sentences; turn one into a readable instruction. */
export function osrmInstruction({ name, ref, maneuver }: OsrmStep): string {
  const road = name || ref || "";
  const onto = road ? ` onto ${road}` : "";
  const side =
    maneuver.modifier === "left" || maneuver.modifier === "right" ? ` on the ${maneuver.modifier}` : "";
  const turn = (maneuver.modifier && TURN_PHRASE[maneuver.modifier]) || "Continue";
  const keep = maneuver.modifier?.includes("left")
    ? "Keep left"
    : maneuver.modifier?.includes("right")
      ? "Keep right"
      : "Continue";

  switch (maneuver.type) {
    case "depart": {
      const heading =
        maneuver.bearing_after !== undefined
          ? ` ${COMPASS[Math.round(maneuver.bearing_after / 45) % 8]}`
          : "";
      return `Head${heading}${road ? ` on ${road}` : ""}`;
    }
    case "arrive":
      return `Arrive at your destination${side}`;
    case "roundabout":
    case "rotary":
      return maneuver.exit
        ? `At the roundabout, take the ${ordinal(maneuver.exit)} exit${onto}`
        : `Enter the roundabout${onto}`;
    case "exit roundabout":
    case "exit rotary":
      return `Exit the roundabout${onto}`;
    case "fork":
      return `${keep} at the fork${onto}`;
    case "merge":
      return `Merge${maneuver.modifier?.includes("left") ? " left" : maneuver.modifier?.includes("right") ? " right" : ""}${onto}`;
    case "on ramp":
      return `Take the ramp${onto}`;
    case "off ramp":
      return `Take the exit${onto}`;
    case "end of road":
      return `At the end of the road, ${turn.toLowerCase()}${onto}`;
    case "new name":
    case "continue":
      return maneuver.modifier && maneuver.modifier !== "straight" ? `${turn}${onto}` : `Continue${onto}`;
    default:
      return `${turn}${onto}`;
  }
}
