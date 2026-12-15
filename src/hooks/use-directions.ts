"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DirectionsError, fetchDirections } from "@pinpoint/core/directions";
import { distanceMeters, type LatLng } from "@pinpoint/core/geo/distance";
import { geolocationErrorMessage, getCurrentPosition, isGeolocationError } from "@/lib/geo/geolocation";
import { MAX_VIA, type Route, type TravelMode } from "@pinpoint/core/routing/types";

export type DirectionsTarget = { pinId: string; title: string; lat: number; lng: number };
/** A stop on the way; each one is also saved as a pin, except people you pick up. */
export type RouteStop = { pinId: string; title: string; lat: number; lng: number };

const PICK_UP = "member:";
/** A stop to pick up another member, where they are right now. */
export const pickUpStop = (userId: string, name: string, at: LatLng): RouteStop => ({
  pinId: `${PICK_UP}${userId}`,
  title: `Pick up ${name}`,
  lat: at.lat,
  lng: at.lng,
});
export const isPickUp = (pinId: string) => pinId.startsWith(PICK_UP);

type Busy = { status: "locating" | "loading"; target: DirectionsTarget; stops: RouteStop[] };

export type DirectionsState =
  | { status: "idle" }
  | Busy
  | {
      status: "ready";
      target: DirectionsTarget;
      stops: RouteStop[];
      /** Where this route starts (your position when it was requested). */
      from: LatLng;
      route: Route;
      /** Changes on every new route, so the map can re-frame it. */
      nonce: number;
    }
  | { status: "error"; target: DirectionsTarget; stops: RouteStop[]; message: string };

/** Orders stops by straight-line distance from the start (good enough for up to 3 stops). */
function orderStops(from: LatLng, stops: RouteStop[]): RouteStop[] {
  return [...stops].sort((a, b) => distanceMeters(from, a) - distanceMeters(from, b));
}

/**
 * Directions from you to a pin, optionally through stops. Uses your live position when you're
 * sharing; otherwise asks the browser for your location once (nothing is sent to the room).
 */
export function useDirections(myLocation: LatLng | null) {
  const [state, setState] = useState<DirectionsState>({ status: "idle" });
  const [mode, setModeState] = useState<TravelMode>("car");
  const abort = useRef<AbortController | null>(null);
  const myLocationRef = useRef(myLocation);
  useEffect(() => {
    myLocationRef.current = myLocation;
  }, [myLocation]);

  /** `from` keeps the previous start (e.g. when adding a stop); omit it to use your current position. */
  const run = useCallback(
    async (target: DirectionsTarget, stops: RouteStop[], travelMode: TravelMode, from?: LatLng) => {
      abort.current?.abort();
      const controller = new AbortController();
      abort.current = controller;

      try {
        let origin = from ?? myLocationRef.current;
        if (!origin) {
          setState({ status: "locating", target, stops });
          const position = await getCurrentPosition({
            enableHighAccuracy: true,
            maximumAge: 30_000,
            timeout: 20_000,
          });
          origin = { lat: position.coords.latitude, lng: position.coords.longitude };
        }
        if (controller.signal.aborted) return;
        const ordered = orderStops(origin, stops);
        setState({ status: "loading", target, stops: ordered });
        const route = await fetchDirections(
          { from: origin, to: target, via: ordered.map(({ lat, lng }) => ({ lat, lng })), mode: travelMode },
          controller.signal,
        );
        if (!controller.signal.aborted) {
          setState({ status: "ready", target, stops: ordered, from: origin, route, nonce: Date.now() });
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        const message = isGeolocationError(err)
          ? geolocationErrorMessage(err)
          : err instanceof DirectionsError
            ? err.message
            : "Couldn't get directions. Try again.";
        setState({ status: "error", target, stops, message });
      }
    },
    [],
  );

  const target = state.status === "idle" ? null : state.target;
  const stops = useMemo(() => (state.status === "idle" ? [] : state.stops), [state]);
  const from = state.status === "ready" ? state.from : undefined;

  /** Directions to `next`; pass `travelMode` to switch mode at the same time (e.g. joining a convoy). */
  const start = useCallback(
    (next: DirectionsTarget, travelMode?: TravelMode, via: RouteStop[] = []) => {
      if (travelMode) setModeState(travelMode);
      void run(next, via.slice(0, MAX_VIA), travelMode ?? mode);
    },
    [run, mode],
  );

  const setMode = useCallback(
    (next: TravelMode) => {
      setModeState(next);
      if (target) void run(target, stops, next, from);
    },
    [run, target, stops, from],
  );

  /** Re-route from where you are now. */
  const refresh = useCallback(() => {
    if (target) void run(target, stops, mode);
  }, [run, target, stops, mode]);

  const addStop = useCallback(
    (stop: RouteStop) => {
      if (!target || stops.length >= MAX_VIA) return;
      void run(target, [...stops, stop], mode, from);
    },
    [run, target, stops, mode, from],
  );

  const removeStop = useCallback(
    (pinId: string) => {
      if (target)
        void run(
          target,
          stops.filter((s) => s.pinId !== pinId),
          mode,
          from,
        );
    },
    [run, target, stops, mode, from],
  );

  /** New route from `from` (e.g. you left the route while navigating) through the stops still ahead. */
  const reroute = useCallback(
    (fromHere: LatLng, remainingStops: RouteStop[]) => {
      if (target) void run(target, remainingStops, mode, fromHere);
    },
    [run, target, mode],
  );

  const close = useCallback(() => {
    abort.current?.abort();
    setState({ status: "idle" });
  }, []);

  useEffect(() => () => abort.current?.abort(), []);

  return { state, mode, start, setMode, refresh, addStop, removeStop, reroute, close };
}
