import { getPlacesProvider } from "@/lib/places";
import {
  MAX_SPREAD_M,
  meetRequestSchema,
  meetSearchRadius,
  minimaxCenter,
  rankMeetingPlaces,
  type MeetErrorCode,
  type MeetResponse,
} from "@pinpoint/core/meet/meet";
import { TtlCache } from "@/lib/server/memory";
import { allowRequest } from "@/lib/server/rate-limit";
import { getServerSession } from "@/lib/server/session";

// Public OpenStreetMap servers can be slow when busy.
export const maxDuration = 60;

const cache = new TtlCache<MeetResponse>(200, 10 * 60_000);
/** Look this much further out when there's too little right in the middle (a river, fields, a suburb). */
const WIDER = 3;
/** Fewer places than this isn't a choice (and can't be voted on). */
const ENOUGH = 2;
/** Searches per user per minute (cached answers don't count); they hit shared public servers. */
const LIMIT_PER_MINUTE = 6;

const fail = (error: MeetErrorCode, status: number) => Response.json({ error }, { status });

/**
 * POST /api/meet  { points: [{lat,lng}, …], category: "coffee" | "food" }
 * Suggests up to 5 places that keep the longest straight-line trip short for everyone.
 */
export async function POST(request: Request) {
  const session = await getServerSession();
  if (!session) return fail("unauthorized", 401);

  const parsed = meetRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("invalid", 400);
  const { points, category } = parsed.data;

  const { center, radiusM } = minimaxCenter(points);
  if (radiusM * 2 > MAX_SPREAD_M) return fail("too_far", 422);

  // Positions rounded to ~100 m so small moves reuse the cached answer.
  const key = `${category}|${points.map((p) => `${p.lat.toFixed(3)},${p.lng.toFixed(3)}`).join(";")}`;
  const cached = cache.get(key);
  if (cached) return Response.json(cached);
  if (!(await allowRequest(session, "meet", LIMIT_PER_MINUTE, 60))) return fail("rate_limited", 429);

  try {
    const signal = AbortSignal.timeout(45_000);
    const search = (searchRadiusM: number) =>
      getPlacesProvider().search({ category, line: [center], radiusM: searchRadiusM, limit: 40 }, signal);
    const near = meetSearchRadius(radiusM);
    let found = await search(near);
    if (found.length < ENOUGH) {
      // Keep what we have if the wider search fails.
      const wider = await search(near * WIDER).catch(() => found);
      if (wider.length > found.length) found = wider;
    }
    const result: MeetResponse = { center, radiusM, places: rankMeetingPlaces(found, points) };
    cache.set(key, result);
    return Response.json(result);
  } catch (err) {
    console.error("Meet: place search failed:", err);
    return fail("places_unavailable", 503);
  }
}
