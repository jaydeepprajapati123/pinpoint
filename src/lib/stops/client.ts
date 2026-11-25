import { formatDuration } from "@/lib/directions";
import { stopsResponseSchema, type StopsErrorCode, type StopsRequest, type StopsResponse } from "./types";

const MESSAGES: Record<StopsErrorCode, string> = {
  unauthorized: "Your session expired. Refresh the page and try again.",
  invalid: "Couldn't search for stops on this route.",
  rate_limited: "That's a lot of searches. Wait a minute and try again.",
  too_far: "That route is too long to search.",
  no_route: "No route found to search along.",
  unavailable: "The directions service isn't responding. Try again in a moment.",
  places_unavailable:
    "The place search (OpenStreetMap) is busy right now. Try again in a minute, or pick another category.",
};

export class StopsError extends Error {
  constructor(code: StopsErrorCode | "network") {
    super(code === "network" ? "Can't reach the server. Check your connection." : MESSAGES[code]);
    this.name = "StopsError";
  }
}

export async function fetchStops(request: StopsRequest, signal?: AbortSignal): Promise<StopsResponse> {
  let res: Response;
  try {
    res = await fetch("/api/stops", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw new StopsError("network");
  }
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const code = (body as { error?: StopsErrorCode } | null)?.error;
    throw new StopsError(code && code in MESSAGES ? code : "places_unavailable");
  }
  const parsed = stopsResponseSchema.safeParse(body);
  if (!parsed.success) throw new StopsError("places_unavailable");
  return parsed.data;
}

/** "+4 min", or "on the way" for negligible detours. */
export function formatDetour(seconds: number): string {
  return seconds < 30 ? "on the way" : `+${formatDuration(seconds)}`;
}

/** Where on the route to look, as offered in the UI. */
export type StopTargetOption = { value: "halfway" | number; label: string };

/** "Halfway" plus "In 30 min / 1 h / 2 h / 3 h" for times that fall well inside the trip. */
export function stopTargetOptions(durationS: number): StopTargetOption[] {
  const timed = [
    { value: 30 * 60, label: "In 30 min" },
    { value: 60 * 60, label: "In 1 h" },
    { value: 2 * 3600, label: "In 2 h" },
    { value: 3 * 3600, label: "In 3 h" },
  ].filter((o) => o.value < durationS * 0.85);
  return [{ value: "halfway", label: "Halfway" }, ...timed];
}
