import type { EmailOtpType } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { safeNextPath } from "@pinpoint/core/auth-redirect";
import type { Database } from "@pinpoint/core/database.types";
import { getSupabaseEnv } from "@/lib/supabase/env";

/**
 * Landing point for links in Supabase emails (confirm email, reset password). Handles both link styles:
 * - `?token_hash=…&type=…` from customised email templates: works on any device.
 * - `?code=…` from the default templates (PKCE): only works in the browser that asked for the email,
 *   because the code verifier lives in that browser's cookies.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const next = safeNextPath(searchParams.get("next"), "/account");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const code = searchParams.get("code");
  const flowId = searchParams.get("sb_flow_id");

  const response = NextResponse.redirect(new URL(next, origin));
  const { url, key } = getSupabaseEnv();
  const supabase = createServerClient<Database>(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet, headers) {
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
        for (const [header, value] of Object.entries(headers ?? {})) response.headers.set(header, value);
      },
    },
  });

  let error: unknown = null;
  if (tokenHash && type) {
    ({ error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type }));
  } else if (code) {
    ({ error } = await supabase.auth.exchangeCodeForSession(code, flowId ? { flowId } : undefined));
  } else {
    // Supabase sends errors back as query/hash params, e.g. an expired link.
    error = searchParams.get("error_description") ?? "missing_token";
  }

  if (!error) return response;

  // Recovery links lead to /auth/reset; anything else is an email confirmation.
  const failure = new URL(next.startsWith("/auth/reset") ? "/forgot-password" : "/account", origin);
  failure.searchParams.set("link_error", "1");
  return NextResponse.redirect(failure);
}
