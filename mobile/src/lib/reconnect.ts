import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * A dead socket can look open for up to a minute. Reopening it makes every channel join again, and the
 * room hooks reload whatever they missed when that happens.
 */
export async function reconnectRealtime(realtime: SupabaseClient["realtime"]): Promise<void> {
  if (realtime.getChannels().length === 0) return;
  await realtime.disconnect();
  realtime.connect();
}
