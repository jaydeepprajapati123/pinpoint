const MESSAGES: Record<string, string> = {
  not_authenticated: "Your session expired. Reopen Pinpoint and try again.",
  profile_required: "Set your name first.",
  too_many_rooms: "You've created a lot of rooms in the last hour. Try again later.",
  not_room_owner: "Only the room owner can do that.",
  not_room_member: "You're not in this room any more.",
  not_sharing: "Location sharing is off for this room.",
  too_many_pins: "You've reached the pin limit for this room. Delete some pins first.",
  pin_not_found: "That pin was removed.",
  too_many_messages: "You're sending messages too fast. Wait a minute and try again.",
  too_many_polls: "This room has too many open polls. Close some first.",
  not_poll_owner: "Only the person who started the poll or the room owner can do that.",
  poll_closed: "This poll is closed.",
  poll_not_found: "That poll was deleted.",
  poll_bad_option: "One of those pins was removed or isn't shared with the room any more.",
};

/** True when the database doesn't have this table or function: its migration hasn't been run. */
export function isNotSetUp(error: unknown): boolean {
  const code = typeof error === "object" && error && "code" in error ? String(error.code) : "";
  return ["PGRST202", "PGRST205", "42P01", "42883"].includes(code);
}

/** Turns Supabase/Postgres errors into something a person can act on. */
export function friendlyError(error: unknown): string {
  const message =
    typeof error === "object" && error && "message" in error ? String(error.message) : String(error);

  for (const [key, text] of Object.entries(MESSAGES)) {
    if (message.includes(key)) return text;
  }
  if (/member_locations|update_my_location/.test(message) && /could not find|does not exist/i.test(message)) {
    return "Live location isn't set up in the database yet. Run supabase/migrations/20261125010000_live_location.sql in the Supabase SQL Editor.";
  }
  if (/push_token|sos_alerts|send_sos/.test(message) && isNotSetUp(error)) {
    return "Notifications aren't set up in the database yet. Run supabase/migrations/20261215000000_sos_and_push.sql in the Supabase SQL Editor.";
  }
  if (/set_room_locked/.test(message) && /could not find|does not exist/i.test(message)) {
    return "Locking rooms isn't set up in the database yet. Run supabase/migrations/20261128000000_room_lock.sql in the Supabase SQL Editor.";
  }
  if (/public\.pins\b|'pins'/.test(message) && /could not find|does not exist/i.test(message)) {
    return "Pins aren't set up in the database yet. Run supabase/migrations/20261125020000_pins.sql in the Supabase SQL Editor.";
  }
  const code = typeof error === "object" && error && "code" in error ? String(error.code) : "";
  if (code === "email_exists" || /already been registered|already registered/i.test(message)) {
    return "That email already has an account. Sign in instead.";
  }
  if (code === "invalid_credentials" || /invalid login credentials/i.test(message)) {
    return "Email or password is incorrect.";
  }
  if (code === "email_not_confirmed" || /email not confirmed/i.test(message)) {
    return "Confirm your email first: open the link we sent you.";
  }
  if (code.startsWith("over_email_send_rate_limit") || /email rate limit/i.test(message)) {
    return "Too many emails sent. Wait a few minutes and try again.";
  }
  if (code === "over_request_rate_limit") {
    return "Too many attempts. Wait a few minutes and try again.";
  }
  if (code === "same_password") {
    return "That's your current password. Choose a different one.";
  }
  if (code === "weak_password" || /password should/i.test(message)) {
    return message || "Choose a stronger password.";
  }
  if (code === "email_address_invalid" || /email address .* is invalid/i.test(message)) {
    return "That email address doesn't look right.";
  }
  if (code === "session_not_found" || /auth session missing/i.test(message)) {
    return "Your session has ended. Request a new link and try again.";
  }
  if (/manual linking is disabled/i.test(message)) {
    return "Saving a guest account with Google needs manual identity linking. Enable it under Authentication → Sign In / Providers in Supabase.";
  }
  if (/identity is already linked|identity_already_exists/i.test(message)) {
    return "That Google account already belongs to another Pinpoint account. Sign in with it instead.";
  }
  if (/unsupported provider|provider is not enabled/i.test(message) && /google/i.test(message)) {
    return "Google sign-in isn't set up in Supabase yet. Enable the Google provider under Authentication → Sign In / Providers.";
  }
  if (/email signups are disabled|email logins are disabled|provider is not enabled/i.test(message)) {
    return "Email sign-in is turned off in Supabase. Enable the Email provider under Authentication → Sign In / Providers.";
  }
  if (/anonymous sign-ins are disabled/i.test(message)) {
    return "Anonymous sign-in is turned off in Supabase. Enable it under Authentication → Sign In / Providers.";
  }
  if (/failed to fetch|network/i.test(message)) {
    return "Can't reach the server. Check your connection.";
  }
  return message || "Something went wrong.";
}
