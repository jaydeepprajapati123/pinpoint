import { setPlatform } from "@pinpoint/core/platform";
import { stopAllSharing } from "./background-sharing";
import { forgetPhone } from "./push";
import { getSiteUrl } from "./site";
import { getSupabaseClient, isSupabaseConfigured } from "./supabase";

/** Connects the shared code in packages/core to this phone app. */
setPlatform({
  isSupabaseConfigured,
  getSupabase: getSupabaseClient,
  getSiteUrl,
  // Signing out, or in as someone else, must not leave this phone sharing in the old account's rooms or
  // getting their notifications.
  beforeSessionEnds: async () => {
    await Promise.all([stopAllSharing(), forgetPhone()]);
  },
  // Renews the token first when it has expired.
  getAccessToken: async () => (await getSupabaseClient().auth.getSession()).data.session?.access_token ?? null,
});
