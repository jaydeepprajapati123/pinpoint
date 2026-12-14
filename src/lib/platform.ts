import { setPlatform } from "@pinpoint/core/platform";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/env";

/** Connects the shared code in packages/core to this website. */
setPlatform({
  isSupabaseConfigured,
  getSupabase: getSupabaseBrowserClient,
  getSiteUrl: () => window.location.origin,
});
