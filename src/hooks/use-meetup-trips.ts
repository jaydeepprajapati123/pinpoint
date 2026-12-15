"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { friendlyError } from "@pinpoint/core/errors";
import { distanceMeters, type LatLng } from "@pinpoint/core/geo/distance";
import { fetchMeetupTrips } from "@pinpoint/core/meet/client";
import type { MeetupTrip } from "@pinpoint/core/meet/trips";
import type { TravelMode } from "@pinpoint/core/routing/types";

export type TripPerson = { userId: string; lat: number; lng: number };
/** A trip with the people as user ids, in pick-up order. */
export type RoomTrip = Omit<MeetupTrip, "people"> & { userIds: string[] };

type Result = {
  /** Which meetup and travel mode this answers. */
  key: string;
  trips: RoomTrip[];
  /** Nobody could route these people. */
  missing: string[];
  sharingChecked: boolean;
  from: Record<string, LatLng>;
  at: number;
};

/** Wait for a burst of changes (people's positions loading in) to settle. */
const SETTLE_MS = 500;
/** Update the trips once someone is this far from where theirs started, but not more often than… */
const MOVED_M = 500;
const REFRESH_EVERY_MS = 60_000;

/**
 * Everyone's trip to the meetup (null: none right now). Loads again when someone appears on or leaves
 * the map, when the travel mode changes, and now and then as people move.
 */
export function useMeetupTrips(meetup: (LatLng & { id: string }) | null, people: TripPerson[], mode: TravelMode) {
  const [result, setResult] = useState<Result | null>(null);
  const [failure, setFailure] = useState<{ key: string; message: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshes, setRefreshes] = useState(0);

  const latest = useRef({ meetup, people });
  useEffect(() => {
    latest.current = { meetup, people };
  });

  const key = meetup ? `${meetup.id}|${mode}` : null;
  const who = useMemo(() => people.map((p) => p.userId).sort().join(","), [people]);

  useEffect(() => {
    if (!key || !who) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      const { meetup: to, people: travellers } = latest.current;
      if (!to || travellers.length === 0) return;
      // Same order for everyone, so the server can answer the whole room from its cache.
      const sorted = [...travellers].sort((a, b) => a.userId.localeCompare(b.userId)).slice(0, 20);
      setLoading(true);
      try {
        const { trips, missing, sharingChecked } = await fetchMeetupTrips(
          { to: { lat: to.lat, lng: to.lng }, people: sorted.map(({ lat, lng }) => ({ lat, lng })), mode },
          controller.signal,
        );
        if (controller.signal.aborted) return;
        setResult({
          key,
          trips: trips.map(({ people: order, ...trip }) => ({ ...trip, userIds: order.map((i) => sorted[i].userId) })),
          missing: missing.map((i) => sorted[i].userId),
          sharingChecked,
          from: Object.fromEntries(sorted.map((p) => [p.userId, { lat: p.lat, lng: p.lng }])),
          at: Date.now(),
        });
        setFailure(null);
      } catch (err) {
        if (!controller.signal.aborted) setFailure({ key, message: friendlyError(err) });
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, SETTLE_MS);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
      setLoading(false);
    };
  }, [key, who, mode, refreshes]);

  const current = result && result.key === key ? result : null;

  const refresh = useCallback(() => setRefreshes((n) => n + 1), []);
  const moved =
    current !== null &&
    people.some((p) => current.from[p.userId] && distanceMeters(p, current.from[p.userId]) > MOVED_M);
  const loadedAt = current?.at ?? 0;
  useEffect(() => {
    if (!moved) return;
    const timer = window.setTimeout(refresh, Math.max(0, loadedAt + REFRESH_EVERY_MS - Date.now()));
    return () => window.clearTimeout(timer);
  }, [moved, loadedAt, refresh]);

  return {
    key,
    trips: current?.trips ?? null,
    missing: current?.missing ?? [],
    /** False when we couldn't check who could travel together. */
    sharingChecked: current?.sharingChecked ?? true,
    loading,
    error: failure && failure.key === key ? failure.message : null,
    refresh,
  };
}
