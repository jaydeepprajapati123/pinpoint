import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";

export type TypedSupabaseClient = SupabaseClient<Database>;

/** What the shared code needs from the app it runs in: the website or the phone app. */
export type Platform = {
  /** False when the app has no Supabase URL or key yet. */
  isSupabaseConfigured: boolean;
  /** The app's one Supabase client. */
  getSupabase: () => TypedSupabaseClient;
  /** Origin of the website, e.g. "https://pinpoint.example": API routes and email links live there. */
  getSiteUrl: () => string;
  /** Runs while the current session still works, before signing out or in as someone else. */
  beforeSessionEnds?: () => Promise<void>;
  /** For the website's API routes, where the app can't rely on cookies. Null when signed out. */
  getAccessToken?: () => Promise<string | null>;
};

let platform: Platform | undefined;

/** Each app calls this once, when its code loads. */
export function setPlatform(value: Platform) {
  platform = value;
}

export function getPlatform(): Platform {
  if (!platform) throw new Error("Call setPlatform() before using @pinpoint/core.");
  return platform;
}

export const getSupabase = () => getPlatform().getSupabase();
