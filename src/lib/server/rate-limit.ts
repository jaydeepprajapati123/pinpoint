import "server-only";
import { RateLimiter } from "./memory";
import type { ServerSession } from "./session";

type Bucket = "directions" | "stops" | "meet" | "meet_trips" | "weather";

const fallbacks = new Map<string, RateLimiter>();
let warned = false;

/**
 * Counts this request against the user's limit for `bucket`: at most `limit` per `windowS` seconds.
 * Uses the shared Postgres counter (consume_rate_limit), so the limit holds across server instances;
 * falls back to a per-instance in-memory limiter if that isn't available (e.g. migration not run).
 */
export async function allowRequest(
  { supabase, userId }: ServerSession,
  bucket: Bucket,
  limit: number,
  windowS: number,
): Promise<boolean> {
  const { data, error } = await supabase.rpc("consume_rate_limit", {
    p_bucket: bucket,
    p_window_seconds: windowS,
  });
  if (!error && typeof data === "number") return data <= limit;

  if (!warned) {
    warned = true;
    console.warn(
      "Shared rate limit unavailable; using per-instance limits. Run supabase/migrations/20261125040000_api_rate_limits.sql.",
      error?.message,
    );
  }
  const key = `${bucket}:${limit}:${windowS}`;
  let limiter = fallbacks.get(key);
  if (!limiter) fallbacks.set(key, (limiter = new RateLimiter(limit, windowS * 1000)));
  return limiter.allow(userId);
}
