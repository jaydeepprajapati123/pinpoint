"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { friendlyError } from "@pinpoint/core/errors";
import { fetchMeetingPlaces } from "./client";
import type { MeetCategory, MeetPlace } from "./meet";

export type MeetPerson = { userId: string; name: string; lat: number; lng: number };

export type MeetingPlacesState =
  | { status: "idle" }
  | { status: "loading"; category: MeetCategory }
  | {
      status: "ready";
      category: MeetCategory;
      /** `farthest`: who has the longest way there. */
      places: (MeetPlace & { farthest: string | null })[];
    }
  | { status: "error"; category: MeetCategory; message: string };

/** Searches for places between these people; a new search replaces the one still running. */
export function useMeetingPlaces(people: MeetPerson[]) {
  const [state, setState] = useState<MeetingPlacesState>({ status: "idle" });
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const search = useCallback(
    async (category: MeetCategory) => {
      abort.current?.abort();
      const controller = new AbortController();
      abort.current = controller;
      setState({ status: "loading", category });
      try {
        const points = people.map(({ lat, lng }) => ({ lat, lng }));
        const { places } = await fetchMeetingPlaces({ points, category }, controller.signal);
        if (controller.signal.aborted) return;
        setState({
          status: "ready",
          category,
          places: places.map((p) => ({ ...p, farthest: people[p.distancesM.indexOf(p.maxM)]?.name ?? null })),
        });
      } catch (err) {
        if (!controller.signal.aborted) setState({ status: "error", category, message: friendlyError(err) });
      }
    },
    [people],
  );

  return { state, search };
}
