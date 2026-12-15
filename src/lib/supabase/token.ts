import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@pinpoint/core/database.types";
import { getSupabaseEnv } from "./env";

/** Per-request client acting as the person this access token belongs to (the phone app has no cookies). */
export function getSupabaseTokenClient(token: string) {
  const { url, key } = getSupabaseEnv();
  return createClient<Database>(url, key, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
