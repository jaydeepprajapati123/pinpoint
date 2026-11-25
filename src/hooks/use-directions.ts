"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { DirectionsError, fetchDirections } from "@/lib/directions";
import type { LatLng } from "@/lib/geo/distance";
import { geolocationErrorMessage, getCurrentPosition, isGeolocationError } from "@/lib/geo/geolocation";
import type { Route, TravelMode } from "@/lib/routing/types";

export type DirectionsTarget = { pinId: string; title: string; lat: number; lng: number };

export type DirectionsState =
  | { status: "idle" }
  | { status: "locating" | "loading"; target: DirectionsTarget }
  | {
      status: "ready";
      target: DirectionsTarget;
      route: Route;
      /** Changes on every new route, so the map can re-frame it. */
      nonce: number;
    }
  | { status: "error"; target: DirectionsTarget; message: string };

/**
 * Directions from you to a pin. Uses your live position when you're sharing; otherwise asks the
 * browser for your location once (nothing is sent to the room).
 */
export function useDirections(myLocation: LatLng | null) {
  const [state, setState] = useState<DirectionsState>({ status: "idle" });
  const [mode, setModeState] = useState<TravelMode>("car");
  const abort = useRef<AbortController | null>(null);
  const myLocationRef = useRef(myLocation);
  useEffect(() => {
    myLocationRef.current = myLocation;
  }, [myLocation]);

  const run = useCallback(async (target: DirectionsTarget, travelMode: TravelMode) => {
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;

    try {
      let from = myLocationRef.current;
      if (!from) {
        setState({ status: "locating", target });
        const position = await getCurrentPosition({
          enableHighAccuracy: true,
          maximumAge: 30_000,
          timeout: 20_000,
        });
        from = { lat: position.coords.latitude, lng: position.coords.longitude };
      }
      if (controller.signal.aborted) return;
      setState({ status: "loading", target });
      const route = await fetchDirections({ from, to: target, mode: travelMode }, controller.signal);
      if (!controller.signal.aborted) setState({ status: "ready", target, route, nonce: Date.now() });
    } catch (err) {
      if (controller.signal.aborted) return;
      const message = isGeolocationError(err)
        ? geolocationErrorMessage(err)
        : err instanceof DirectionsError
          ? err.message
          : "Couldn't get directions. Try again.";
      setState({ status: "error", target, message });
    }
  }, []);

  const target = state.status === "idle" ? null : state.target;

  const start = useCallback((next: DirectionsTarget) => void run(next, mode), [run, mode]);

  const setMode = useCallback(
    (next: TravelMode) => {
      setModeState(next);
      if (target) void run(target, next);
    },
    [run, target],
  );

  const refresh = useCallback(() => {
    if (target) void run(target, mode);
  }, [run, target, mode]);

  const close = useCallback(() => {
    abort.current?.abort();
    setState({ status: "idle" });
  }, []);

  useEffect(() => () => abort.current?.abort(), []);

  return { state, mode, start, setMode, refresh, close };
}
