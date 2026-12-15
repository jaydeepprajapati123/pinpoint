"use client";

import { useEffect, useRef, useState } from "react";
import { friendlyError } from "./errors";
import { joinRoom } from "./rooms";

export type JoinState =
  | { status: "pending" }
  | { status: "ok"; roomId: string }
  | { status: "not_found" }
  | { status: "rate_limited" }
  | { status: "locked" }
  | { status: "error"; message: string };

/**
 * Opening a room's link is how you join it: join_room is idempotent for existing members. Waits until
 * `ready` (signed in with a name). Use one component instance per code.
 */
export function useJoinRoom(code: string, ready: boolean): JoinState {
  const [join, setJoin] = useState<JoinState>({ status: "pending" });
  const attemptedFor = useRef<string | null>(null);

  useEffect(() => {
    if (!ready || attemptedFor.current === code) return;
    attemptedFor.current = code;
    joinRoom(code)
      .then((result) => setJoin(result.status === "ok" ? { status: "ok", roomId: result.room_id } : result))
      .catch((err) => setJoin({ status: "error", message: friendlyError(err) }));
  }, [ready, code]);

  return join;
}
