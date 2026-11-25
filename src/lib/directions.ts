import { routeSchema, type DirectionsErrorCode, type Route, type RouteRequest } from "@/lib/routing/types";

const MESSAGES: Record<DirectionsErrorCode, string> = {
  unauthorized: "Your session expired. Refresh the page and try again.",
  invalid: "Couldn't work out the route for those points.",
  rate_limited: "Too many route requests. Wait a minute and try again.",
  too_far: "That's too far to route (over 1,500 km in a straight line).",
  no_route: "No route found. The pin may not be reachable this way; try another travel mode.",
  unavailable: "The directions service isn't responding. Try again in a moment.",
};

export class DirectionsError extends Error {
  constructor(readonly code: DirectionsErrorCode | "network") {
    super(code === "network" ? "Can't reach the server. Check your connection." : MESSAGES[code]);
    this.name = "DirectionsError";
  }
}

export async function fetchDirections(request: RouteRequest, signal?: AbortSignal): Promise<Route> {
  let res: Response;
  try {
    res = await fetch("/api/directions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw new DirectionsError("network");
  }
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const code = (body as { error?: DirectionsErrorCode } | null)?.error;
    throw new DirectionsError(code && code in MESSAGES ? code : "unavailable");
  }
  const parsed = routeSchema.safeParse(body);
  if (!parsed.success) throw new DirectionsError("unavailable");
  return parsed.data;
}

/** "850 m", "12.4 km", "120 km" */
export function formatDistance(meters: number): string {
  if (meters < 1000) return `${Math.max(0, Math.round(meters / 10) * 10)} m`;
  const km = meters / 1000;
  return `${km < 100 ? km.toFixed(1) : Math.round(km)} km`;
}

/** "under 1 min", "12 min", "1 h 5 min", "3 h" */
export function formatDuration(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  if (minutes < 1) return "under 1 min";
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** Clock time of arrival if leaving now, e.g. "14:35". */
export function formatArrival(seconds: number, now = Date.now()): string {
  return new Date(now + seconds * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}
