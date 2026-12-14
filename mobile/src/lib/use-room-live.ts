import type { RealtimeChannel } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { friendlyError } from "@/lib/errors";
import {
  fetchLocations,
  locationRemovedSchema,
  locationRowSchema,
  newer,
  roomChannelTopic,
  type MemberLocation,
} from "@/lib/locations";
import { fetchMembers, type MemberWithProfile } from "@/lib/rooms";
import { getSupabaseBrowserClient } from "./supabase";

export type LiveStatus = "connecting" | "live" | "offline";

/** Members and live positions of a room. Phase 0 only: Phase 1 shares the web's useRoomChannel. */
export function useRoomLive(roomId: string) {
  const [members, setMembers] = useState<MemberWithProfile[]>([]);
  const [locations, setLocations] = useState<Record<string, MemberLocation>>({});
  const [status, setStatus] = useState<LiveStatus>("connecting");
  const [error, setError] = useState<string | null>(null);
  // Phones cut the socket of a suspended app, so connect again each time it comes back.
  const [visit, setVisit] = useState(0);

  useEffect(() => {
    let wasAway = false;
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "background") wasAway = true;
      else if (state === "active" && wasAway) {
        wasAway = false;
        setVisit((v) => v + 1);
      }
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    const topic = roomChannelTopic(roomId);
    let cancelled = false;
    let channel: RealtimeChannel | null = null;

    const load = async () => {
      try {
        const [people, rows] = await Promise.all([fetchMembers(roomId), fetchLocations(roomId)]);
        if (cancelled) return;
        setMembers(people);
        setLocations((prev) =>
          Object.fromEntries(rows.map((row) => [row.userId, newer(prev[row.userId], row)])),
        );
        setError(null);
      } catch (err) {
        if (!cancelled) setError(friendlyError(err));
      }
    };

    void (async () => {
      // A channel on this topic may still be closing; adding listeners to it would throw.
      const previous = supabase.getChannels().find((c) => c.topic === `realtime:${topic}`);
      if (previous) await supabase.removeChannel(previous);
      await supabase.realtime.setAuth();
      if (cancelled) return;
      channel = supabase
        .channel(topic, { config: { private: true } })
        .on("broadcast", { event: "location" }, ({ payload }) => {
          const parsed = locationRowSchema.safeParse(payload);
          if (!parsed.success) return;
          const row = parsed.data;
          setLocations((prev) => ({ ...prev, [row.userId]: newer(prev[row.userId], row) }));
        })
        .on("broadcast", { event: "location_removed" }, ({ payload }) => {
          const parsed = locationRemovedSchema.safeParse(payload);
          if (!parsed.success) return;
          setLocations((prev) => {
            const next = { ...prev };
            delete next[parsed.data.user_id];
            return next;
          });
        })
        .subscribe((state) => {
          if (cancelled) return;
          if (state === "SUBSCRIBED") {
            setStatus("live");
            void load();
          } else setStatus("offline");
        });
    })().catch((err) => {
      if (!cancelled) setError(friendlyError(err));
    });

    return () => {
      cancelled = true;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [roomId, visit]);

  return { members, locations, status, error };
}
