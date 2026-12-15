import { isAbortError, postToApi } from "@pinpoint/core/api";
import { DirectionsError } from "@pinpoint/core/directions";
import type { DirectionsErrorCode } from "@pinpoint/core/routing/types";
import { meetupTripsResponseSchema, type MeetupTripsRequest, type MeetupTripsResponse } from "./trips";
import { meetResponseSchema, type MeetErrorCode, type MeetRequest, type MeetResponse } from "./meet";

const MESSAGES: Record<MeetErrorCode, string> = {
  unauthorized: "Your session expired. Reopen Pinpoint and try again.",
  invalid: "Couldn't search for a meeting point.",
  rate_limited: "That's a lot of searches. Wait a minute and try again.",
  too_far: "Everyone is too far apart to suggest a place to meet.",
  places_unavailable: "The place search (OpenStreetMap) is busy right now. Try again in a minute.",
};

export class MeetError extends Error {
  constructor(code: MeetErrorCode | "network") {
    super(code === "network" ? "Can't reach the server. Check your connection." : MESSAGES[code]);
    this.name = "MeetError";
  }
}

export async function fetchMeetingPlaces(request: MeetRequest, signal?: AbortSignal): Promise<MeetResponse> {
  let res: Response;
  try {
    res = await postToApi("/api/meet", request, signal);
  } catch (err) {
    if (isAbortError(err)) throw err;
    throw new MeetError("network");
  }
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const code = (body as { error?: MeetErrorCode } | null)?.error;
    throw new MeetError(code && code in MESSAGES ? code : "places_unavailable");
  }
  const parsed = meetResponseSchema.safeParse(body);
  if (!parsed.success) throw new MeetError("places_unavailable");
  return parsed.data;
}

/** Everyone's way to the meetup, with shared trips for people who start near each other. */
export async function fetchMeetupTrips(request: MeetupTripsRequest, signal?: AbortSignal): Promise<MeetupTripsResponse> {
  let res: Response;
  try {
    res = await postToApi("/api/meet/trips", request, signal);
  } catch (err) {
    if (isAbortError(err)) throw err;
    throw new DirectionsError("network");
  }
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) throw new DirectionsError((body as { error?: DirectionsErrorCode } | null)?.error ?? "unavailable");
  const parsed = meetupTripsResponseSchema.safeParse(body);
  if (!parsed.success) throw new DirectionsError("unavailable");
  return parsed.data;
}
