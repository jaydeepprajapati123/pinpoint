import { useEffect, useState } from "react";
import { friendlyError } from "@pinpoint/core/errors";
import {
  fetchLocations,
  locationRemovedSchema,
  locationRowSchema,
  newer,
  roomChannelTopic,
  type MemberLocation,
} from "@pinpoint/core/locations";
import { getSupabase } from "@pinpoint/core/platform";
import { openChannel } from "@pinpoint/core/realtime";
import { useAppReturn } from "./use-app-return";

export type LiveStatus = "connecting" | "live" | "offline";

/** Live positions in a room. Phase 2 replaces this with the web's useRoomChannel. */
export function useRoomLive(roomId: string) {
  const [locations, setLocations] = useState<Record<string, MemberLocation>>({});
  const [status, setStatus] = useState<LiveStatus>("connecting");
  const [error, setError] = useState<string | null>(null);
  // Phones cut the socket of a suspended app, so connect again each time it comes back.
  const [visit, setVisit] = useState(0);
  useAppReturn(() => setVisit((v) => v + 1));

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        const rows = await fetchLocations(roomId);
        if (cancelled) return;
        setLocations((prev) =>
          Object.fromEntries(rows.map((row) => [row.userId, newer(prev[row.userId], row)])),
        );
        setError(null);
      } catch (err) {
        if (!cancelled) setError(friendlyError(err));
      }
    };

    const close = openChannel(getSupabase(), roomChannelTopic(roomId), { config: { private: true } }, (channel) =>
      channel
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
        }),
    );

    return () => {
      cancelled = true;
      close();
    };
  }, [roomId, visit]);

  return { locations, status, error };
}
