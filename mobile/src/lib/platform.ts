import { setPlatform } from "@pinpoint/core/platform";
import { stopAllSharing } from "./background-sharing";
import { getSiteUrl } from "./site";
import { getSupabaseClient, isSupabaseConfigured } from "./supabase";

/** Connects the shared code in packages/core to this phone app. */
setPlatform({
  isSupabaseConfigured,
  getSupabase: getSupabaseClient,
  getSiteUrl,
  // Signing out, or in as someone else, must not leave this phone sharing in the old account's rooms.
  beforeSessionEnds: stopAllSharing,
});
