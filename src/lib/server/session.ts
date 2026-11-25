import "server-only";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { getSupabaseServerClient } from "@/lib/supabase/server";

/** The signed-in user's id (guests included), or null. For Route Handlers. */
export async function getSignedInUserId(): Promise<string | null> {
  if (!isSupabaseConfigured) return null;
  const supabase = await getSupabaseServerClient();
  const { data } = await supabase.auth.getClaims();
  return data?.claims?.sub ?? null;
}
