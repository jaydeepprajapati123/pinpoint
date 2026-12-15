import { getPlatform } from "./platform";

/**
 * Only same-site paths are allowed as post-auth destinations, so a crafted email link
 * can't bounce people to another site.
 */
export function safeNextPath(next: string | null | undefined, fallback = "/"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}

/** Link target for Supabase emails. Must be allowed under Authentication → URL Configuration. */
export function authRedirectUrl(next: string): string {
  const url = new URL("/auth/confirm", getPlatform().getSiteUrl());
  url.searchParams.set("next", safeNextPath(next));
  return url.toString();
}
