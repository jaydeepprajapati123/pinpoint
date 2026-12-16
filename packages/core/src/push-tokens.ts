import { getSupabase } from "@pinpoint/core/platform";

/** Has this phone notified about your rooms. A phone belongs to whoever signed in on it last. */
export async function registerPushToken(token: string): Promise<void> {
  const { error } = await getSupabase().rpc("register_push_token", { p_token: token });
  if (error) throw error;
}

export async function unregisterPushToken(token: string): Promise<void> {
  const { error } = await getSupabase().rpc("unregister_push_token", { p_token: token });
  if (error) throw error;
}
