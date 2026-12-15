import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "@pinpoint/core/database.types";
import type { TypedSupabaseClient } from "@pinpoint/core/platform";
import { fetchWithServerClock } from "@pinpoint/core/server-clock";
import { getSupabaseEnv } from "./env";

let client: TypedSupabaseClient | undefined;

/** Singleton browser client: one auth session and one realtime socket per tab. */
export function getSupabaseBrowserClient(): TypedSupabaseClient {
  if (!client) {
    const { url, key } = getSupabaseEnv();
    client = createBrowserClient<Database>(url, key, {
      global: { fetch: fetchWithServerClock },
      // Browsers throttle timers in background tabs, which delays Realtime's heartbeat until the
      // server drops the socket (members blink offline about once a minute). A Web Worker's timer
      // keeps running, so the connection, presence and location updates stay up.
      realtime: { worker: true },
    });
  }
  return client;
}
