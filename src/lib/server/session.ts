import "server-only";
import { headers } from "next/headers";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseTokenClient } from "@/lib/supabase/token";

export type ServerSession = {
  userId: string;
  supabase: Awaited<ReturnType<typeof getSupabaseServerClient>>;
};

/**
 * The signed-in user (guests included) and a Supabase client acting as them, or null. The website sends
 * cookies; the phone app sends `Authorization: Bearer <access token>`. Both are verified the same way.
 */
export async function getServerSession(): Promise<ServerSession | null> {
  if (!isSupabaseConfigured) return null;
  const token = /^Bearer (\S+)$/i.exec((await headers()).get("authorization") ?? "")?.[1];
  const supabase = token ? getSupabaseTokenClient(token) : await getSupabaseServerClient();
  const { data } = await supabase.auth.getClaims(token);
  const userId = data?.claims?.sub;
  return userId ? { userId, supabase } : null;
}
