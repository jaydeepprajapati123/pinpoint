import type { RealtimeChannel, RealtimeChannelOptions } from "@supabase/supabase-js";
import type { TypedSupabaseClient } from "./platform";

/**
 * Opens a Realtime channel and returns a cleanup function.
 *
 * `supabase.channel(topic)` hands back an existing channel with the same topic, even one that is
 * still leaving (an effect re-running, React Strict Mode). Adding listeners to that channel or
 * subscribing it again throws, so wait for any previous channel on the topic to close first.
 */
export function openChannel(
  supabase: TypedSupabaseClient,
  topic: string,
  options: RealtimeChannelOptions,
  setup: (channel: RealtimeChannel) => RealtimeChannel,
): () => void {
  let cancelled = false;
  let channel: RealtimeChannel | null = null;

  void (async () => {
    const previous = supabase.getChannels().find((c) => c.topic === `realtime:${topic}`);
    if (previous) await supabase.removeChannel(previous);
    // Private channels are authorized with the user's JWT; make sure the socket has the current one.
    if (options.config?.private) await supabase.realtime.setAuth();
    if (cancelled) return;
    channel = setup(supabase.channel(topic, options));
  })();

  return () => {
    cancelled = true;
    if (channel) void supabase.removeChannel(channel);
  };
}
