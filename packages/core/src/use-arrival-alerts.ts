"use client";

import { useEffect, useRef } from "react";
import { updateFences, type FencePerson, type FencePin, type FenceState } from "@pinpoint/core/geo/geofence";

/** Don't repeat an alert for the same person and pin within this long (someone pacing at the edge). */
const REPEAT_AFTER_MS = 3 * 60_000;

/**
 * Reports when another member arrives at or leaves a pin you can see. Worked out on this device from
 * the live positions already on the map, so it needs no server and only runs while the room is open.
 */
export function useArrivalAlerts({
  people,
  pins,
  nameOf,
  titleOf,
  onAlert,
}: {
  /** Other members with a current (not stale) position. */
  people: FencePerson[];
  pins: FencePin[];
  nameOf: (userId: string) => string;
  titleOf: (pinId: string) => string;
  /** Shows the message, e.g. "Aarav arrived at Café". */
  onAlert: (message: string, kind: "arrived" | "left") => void;
}) {
  const state = useRef<FenceState>({});
  const lastAlert = useRef(new Map<string, number>());

  useEffect(() => {
    const { next, events } = updateFences(state.current, people, pins);
    state.current = next;
    const now = Date.now();
    for (const e of events) {
      const k = `${e.userId}:${e.pinId}:${e.kind}`;
      if (now - (lastAlert.current.get(k) ?? 0) < REPEAT_AFTER_MS) continue;
      lastAlert.current.set(k, now);
      onAlert(`${nameOf(e.userId)} ${e.kind === "arrived" ? "arrived at" : "left"} ${titleOf(e.pinId)}`, e.kind);
    }
    // The functions only format and show the message; a change in them alone shouldn't re-run the check.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [people, pins]);
}
