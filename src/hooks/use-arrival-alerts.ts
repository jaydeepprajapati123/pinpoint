"use client";

import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { updateFences, type FencePerson, type FencePin, type FenceState } from "@pinpoint/core/geo/geofence";

/** Don't repeat an alert for the same person and pin within this long (someone pacing at the edge). */
const REPEAT_AFTER_MS = 3 * 60_000;

/**
 * Shows a toast when another member arrives at or leaves a pin you can see. Worked out on this
 * device from the live positions already on the map, so it needs no server and only runs while the
 * room is open.
 */
export function useArrivalAlerts({
  people,
  pins,
  nameOf,
  titleOf,
}: {
  /** Other members with a current (not stale) position. */
  people: FencePerson[];
  pins: FencePin[];
  nameOf: (userId: string) => string;
  titleOf: (pinId: string) => string;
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
      const who = nameOf(e.userId);
      const where = titleOf(e.pinId);
      if (e.kind === "arrived") toast.success(`${who} arrived at ${where}`);
      else toast(`${who} left ${where}`);
    }
    // nameOf / titleOf only format the message; a change in them alone shouldn't re-run the check.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [people, pins]);
}
