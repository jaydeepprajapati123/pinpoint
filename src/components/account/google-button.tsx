"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { authRedirectUrl } from "@pinpoint/core/auth-redirect";
import { friendlyError } from "@pinpoint/core/errors";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { cn } from "@/lib/utils";

/**
 * "Continue with Google" is off until Google is set up as a Supabase auth provider (and, for guests
 * keeping their rooms, manual identity linking is enabled). Then set NEXT_PUBLIC_GOOGLE_AUTH=1.
 */
export const GOOGLE_AUTH_ENABLED = process.env.NEXT_PUBLIC_GOOGLE_AUTH === "1";

let googleCheck: Promise<boolean> | null = null;

/**
 * Asks Supabase whether the Google provider is on. If it's off, signInWithOAuth would send people to
 * a raw JSON error page, so the sign-in button checks first. Network trouble counts as "on" and lets
 * the redirect try.
 */
function googleProviderEnabled(): Promise<boolean> {
  googleCheck ??= (async () => {
    try {
      const { url, key } = getSupabaseEnv();
      const res = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } });
      if (!res.ok) return true;
      const settings = (await res.json()) as { external?: { google?: boolean } };
      return settings.external?.google !== false;
    } catch {
      return true;
    }
  })();
  return googleCheck;
}

/**
 * `sign-in` signs in to (or creates) the Google-backed account. `link` adds Google to the current
 * guest account, so it keeps the same user id, rooms and pins. Both stay hidden until
 * NEXT_PUBLIC_GOOGLE_AUTH=1.
 */
export function GoogleButton({ mode, next, className }: { mode: "sign-in" | "link"; next: string; className?: string }) {
  const [pending, setPending] = useState(false);
  if (!GOOGLE_AUTH_ENABLED) return null;

  const go = async () => {
    setPending(true);
    if (!(await googleProviderEnabled())) {
      toast.error("Google sign-in isn't set up yet. Use email, or continue as a guest.");
      setPending(false);
      return;
    }
    const supabase = getSupabaseBrowserClient();
    const options = { redirectTo: authRedirectUrl(next) };
    const { error } =
      mode === "link"
        ? await supabase.auth.linkIdentity({ provider: "google", options })
        : await supabase.auth.signInWithOAuth({ provider: "google", options });
    // On success the browser is already leaving for Google.
    if (error) {
      toast.error(friendlyError(error));
      setPending(false);
    }
  };

  return (
    <Button type="button" variant="outline" onClick={go} disabled={pending} className={cn("w-full", className)}>
      <GoogleLogo />
      {pending ? "Opening Google…" : mode === "link" ? "Save with Google" : "Continue with Google"}
    </Button>
  );
}

function GoogleLogo() {
  return (
    <svg viewBox="0 0 48 48" className="size-4" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}
