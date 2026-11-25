"use client";

import { useCallback, useEffect, useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { openChannel } from "@/lib/supabase/realtime";
import type { Room } from "@/lib/supabase/database.types";
import { fetchMembers, fetchRoom, type MemberWithProfile } from "@/lib/rooms";

export type RoomState =
  | { status: "loading" }
  | { status: "ready"; room: Room; members: MemberWithProfile[] }
  /** Room deleted, or the current user was removed / left. */
  | { status: "gone" }
  | { status: "error"; message: string };

/** Loads a room the user already belongs to and keeps it in sync via Realtime. */
export function useRoom(roomId: string | null) {
  const [state, setState] = useState<RoomState>({ status: "loading" });

  const refresh = useCallback(async () => {
    if (!roomId) return;
    try {
      const [room, members] = await Promise.all([fetchRoom(roomId), fetchMembers(roomId)]);
      setState(room ? { status: "ready", room, members } : { status: "gone" });
    } catch (err) {
      setState({ status: "error", message: err instanceof Error ? err.message : String(err) });
    }
  }, [roomId]);

  useEffect(() => {
    if (!roomId) return;
    const supabase = getSupabaseBrowserClient();
    let cancelled = false;
    const refetch = () => {
      if (!cancelled) void refresh();
    };

    // DELETE events can't be filtered server-side, so check the primary key ourselves.
    // `wait`: report SUBSCRIBED only once the server is really streaming database changes, so the
    // refetch below can't run in the gap where changes are silently missed.
    const options = { config: { postgres_changes_options: { wait: true } } };
    const close = openChannel(supabase, `room-db:${roomId}`, options, (channel) =>
      channel
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "room_members", filter: `room_id=eq.${roomId}` },
          refetch,
        )
        .on(
          "postgres_changes",
          { event: "UPDATE", schema: "public", table: "room_members", filter: `room_id=eq.${roomId}` },
          refetch,
        )
        .on("postgres_changes", { event: "DELETE", schema: "public", table: "room_members" }, (payload) => {
          if ((payload.old as { room_id?: string }).room_id === roomId) refetch();
        })
        .on(
          "postgres_changes",
          { event: "UPDATE", schema: "public", table: "rooms", filter: `id=eq.${roomId}` },
          refetch,
        )
        .on("postgres_changes", { event: "DELETE", schema: "public", table: "rooms" }, (payload) => {
          if ((payload.old as { id?: string }).id === roomId) refetch();
        })
        .subscribe((status) => {
          // Catch up on anything missed while (re)connecting.
          if (status === "SUBSCRIBED") refetch();
        }),
    );

    return () => {
      cancelled = true;
      close();
    };
  }, [roomId, refresh]);

  return { state, refresh };
}
