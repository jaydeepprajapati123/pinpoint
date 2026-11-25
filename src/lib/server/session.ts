import "server-only";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export type ServerSession = {
  userId: string;
  supabase: Awaited<ReturnType<typeof getSupabaseServerClient>>;
};

/** The signed-in user (guests included) and a Supabase client acting as them, or null. */
export async function getServerSession(): Promise<ServerSession | null> {
  if (!isSupabaseConfigured) return null;
  const supabase = await getSupabaseServerClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  return userId ? { userId, supabase } : null;
}
