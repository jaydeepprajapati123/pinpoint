import { distanceMeters } from "@pinpoint/core/geo/distance";
import {
  meetupTripsRequestSchema,
  planTrips,
  type MeetupTrip,
  type MeetupTripsRequest,
  type MeetupTripsResponse,
} from "@pinpoint/core/meet/trips";
import { MAX_DISTANCE_M, NoRouteError, type DirectionsErrorCode } from "@pinpoint/core/routing/types";
import { getRoutingProvider } from "@/lib/routing";
import { getRoute } from "@/lib/server/directions-service";
import { TtlCache } from "@/lib/server/memory";
import { allowRequest } from "@/lib/server/rate-limit";
import { getServerSession } from "@/lib/server/session";

// Up to 20 routes, a few at a time.
export const maxDuration = 60;

const cache = new TtlCache<MeetupTripsResponse>(200, 5 * 60_000);
/** Requests per user per minute (cached answers don't count); each one needs several routes. */
const LIMIT_PER_MINUTE = 8;
/** Routes fetched at once; the default routing servers are shared and fair-use only. */
const PARALLEL = 2;

type Outcome = MeetupTripsResponse | { error: "no_route" | "unavailable" };
/** When a vote ends the whole room asks at the same moment; they share one computation. */
const inFlight = new Map<string, Promise<Outcome>>();

const fail = (error: DirectionsErrorCode, status: number) => Response.json({ error }, { status });

/**
 * POST /api/meet/trips  { to, people: [{lat,lng}, …], mode }
 * A route to the meetup for everyone; people who start near each other share one where that works.
 */
export async function POST(request: Request) {
  const session = await getServerSession();
  if (!session) return fail("unauthorized", 401);

  const parsed = meetupTripsRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("invalid", 400);
  const req = parsed.data;

  // ~11 m precision: the room's members ask for the same thing at about the same time.
  const key = `${req.mode}|${[req.to, ...req.people].map((p) => `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`).join(";")}`;
  const cached = cache.get(key);
  if (cached) return Response.json(cached);
  if (!inFlight.has(key) && !(await allowRequest(session, "meet_trips", LIMIT_PER_MINUTE, 60))) {
    return fail("rate_limited", 429);
  }

  // Looked up again: someone else may have started while we checked the limit.
  let pending = inFlight.get(key);
  if (!pending) {
    pending = findTrips(req, key).finally(() => inFlight.delete(key));
    inFlight.set(key, pending);
  }
  const outcome = await pending;
  if ("error" in outcome) return fail(outcome.error, outcome.error === "no_route" ? 422 : 502);
  return Response.json(outcome);
}

async function findTrips(req: MeetupTripsRequest, key: string): Promise<Outcome> {
  const trips: MeetupTrip[] = [];
  const missing: number[] = [];
  let providerFailed = false;

  const { groups, sharingChecked } = await plan(req);
  const queue = groups.filter((people) => {
    const tooFar = people.some((i) => distanceMeters(req.people[i], req.to) > MAX_DISTANCE_M);
    if (tooFar) missing.push(...people);
    return !tooFar;
  });
  const worker = async () => {
    for (let people = queue.shift(); people; people = queue.shift()) {
      const [from, ...via] = people.map((i) => req.people[i]);
      try {
        const { route } = await getRoute({ from, via, to: req.to, mode: req.mode });
        const { distanceM, durationS, coordinates, legs } = route;
        trips.push({ people, distanceM, durationS, coordinates, legs });
      } catch (err) {
        missing.push(...people);
        if (err instanceof NoRouteError) continue;
        providerFailed = true;
        console.error("Meetup trips: route failed:", err);
      }
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));

  if (trips.length === 0) return { error: providerFailed ? "unavailable" : "no_route" };
  const result = { trips: trips.sort((a, b) => a.people[0] - b.people[0]), missing, sharingChecked };
  // Don't hold on to an answer that's incomplete only because the provider hiccuped.
  if (!providerFailed && sharingChecked) cache.set(key, result);
  return result;
}

/** Who travels with whom. Without travel times everyone simply gets their own route. */
async function plan({
  people,
  to,
  mode,
}: MeetupTripsRequest): Promise<{ groups: number[][]; sharingChecked: boolean }> {
  const alone = people.map((_, i) => [i]);
  if (people.length < 2) return { groups: alone, sharingChecked: true };
  try {
    const points = [...people, to];
    const times = await getRoutingProvider().matrix(
      points,
      people.map((_, i) => i),
      points.map((_, i) => i),
      mode,
      AbortSignal.timeout(12_000),
    );
    return { groups: planTrips(people, to, times), sharingChecked: true };
  } catch (err) {
    console.error("Meetup trips: travel times failed:", err);
    return { groups: alone, sharingChecked: false };
  }
}
