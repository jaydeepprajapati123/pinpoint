import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { AppState } from "react-native";
import type { Database } from "@/lib/supabase/database.types";
import { sessionStorage } from "./session-storage";

export type TypedSupabaseClient = SupabaseClient<Database>;

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export const isSupabaseConfigured = Boolean(url && key);

let client: TypedSupabaseClient | undefined;

/**
 * The app's Supabase client. It has the web client's name because shared code in ../src/lib imports
 * "@/lib/supabase/client", which tsconfig.json points here.
 */
export function getSupabaseBrowserClient(): TypedSupabaseClient {
  if (!client) {
    if (!url || !key) throw new Error("Missing EXPO_PUBLIC_SUPABASE_URL or EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY.");
    const created = createClient<Database>(url, key, {
      auth: { storage: sessionStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    });
    client = created;
    // The refresh timer only makes sense in the foreground. In the background, each location update
    // asks for the session, which renews an expired token on demand.
    AppState.addEventListener("change", (state) => {
      if (state === "active") void created.auth.startAutoRefresh();
      else void created.auth.stopAutoRefresh();
    });
  }
  return client;
}
