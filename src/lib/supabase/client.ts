import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { getSupabaseEnv } from "./env";

export type TypedSupabaseClient = SupabaseClient<Database>;

let client: TypedSupabaseClient | undefined;

/** Singleton browser client: one auth session and one realtime socket per tab. */
export function getSupabaseBrowserClient(): TypedSupabaseClient {
  if (!client) {
    const { url, key } = getSupabaseEnv();
    client = createBrowserClient<Database>(url, key, {
      // Browsers throttle timers in background tabs, which delays Realtime's heartbeat until the
      // server drops the socket (members blink offline about once a minute). A Web Worker's timer
      // keeps running, so the connection, presence and location updates stay up.
      realtime: { worker: true },
    });
  }
  return client;
}
