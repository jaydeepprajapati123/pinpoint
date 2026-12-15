import { createClient } from "@supabase/supabase-js";
import type { Database } from "@pinpoint/core/database.types";
import type { TypedSupabaseClient } from "@pinpoint/core/platform";
import { fetchWithServerClock } from "@pinpoint/core/server-clock";
import { AppState } from "react-native";
import { reconnectRealtime } from "./reconnect";
import { sessionStorage } from "./session-storage";

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export const isSupabaseConfigured = Boolean(url && key);

/** Away this long (ms), assume the phone cut the live connection: the server drops silent ones too. */
const STALE_SOCKET_MS = 30_000;

let client: TypedSupabaseClient | undefined;

export function getSupabaseClient(): TypedSupabaseClient {
  if (!client) {
    if (!url || !key) throw new Error("Missing EXPO_PUBLIC_SUPABASE_URL or EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY.");
    const created = createClient<Database>(url, key, {
      global: { fetch: fetchWithServerClock },
      auth: { storage: sessionStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    });
    // Same class, but the shared type resolves to the web app's copy of supabase-js, which TypeScript
    // treats as a different one.
    client = created as unknown as TypedSupabaseClient;
    // The refresh timer only makes sense in the foreground. In the background, each location update
    // asks for the session, which renews an expired token on demand.
    let leftAt = Date.now();
    AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void created.auth.startAutoRefresh();
        if (Date.now() - leftAt > STALE_SOCKET_MS) void reconnectRealtime(created.realtime);
      } else {
        leftAt = Date.now();
        void created.auth.stopAutoRefresh();
      }
    });
  }
  return client;
}
