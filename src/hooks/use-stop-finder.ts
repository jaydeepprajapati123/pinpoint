"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { LatLng } from "@pinpoint/core/geo/distance";
import type { TravelMode } from "@pinpoint/core/routing/types";
import type { StopCategory } from "@pinpoint/core/stops/categories";
import { fetchStops, StopsError } from "@pinpoint/core/stops/client";
import type { StopsResponse } from "@pinpoint/core/stops/types";

export type StopFinderRoute = { from: LatLng; to: LatLng; via: LatLng[]; mode: TravelMode };

export type StopFinderState =
  | { status: "idle" }
  | { status: "loading"; category: StopCategory }
  | { status: "ready"; category: StopCategory; result: StopsResponse; nonce: number }
  | { status: "error"; category: StopCategory; message: string };

type Tagged = StopFinderState & { routeKey: number | null };

/**
 * Searches for stops along the current route. Results belong to the route they were searched on
 * (`routeKey`, e.g. the directions nonce): when the route changes they're dropped automatically.
 */
export function useStopFinder(route: StopFinderRoute | null, routeKey: number | null) {
  const [tagged, setTagged] = useState<Tagged>({ status: "idle", routeKey: null });
  const [at, setAtState] = useState<"halfway" | number>("halfway");
  const abort = useRef<AbortController | null>(null);
  const routeRef = useRef({ route, routeKey });
  useEffect(() => {
    routeRef.current = { route, routeKey };
  }, [route, routeKey]);

  const search = useCallback(async (category: StopCategory, where: "halfway" | number) => {
    const { route: current, routeKey: key } = routeRef.current;
    if (!current) return;
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    setTagged({ status: "loading", category, routeKey: key });
    try {
      const result = await fetchStops({ ...current, category, at: where }, controller.signal);
      if (!controller.signal.aborted)
        setTagged({ status: "ready", category, result, nonce: Date.now(), routeKey: key });
    } catch (err) {
      if (controller.signal.aborted) return;
      const message = err instanceof StopsError ? err.message : "Couldn't search for stops. Try again.";
      setTagged({ status: "error", category, message, routeKey: key });
    }
  }, []);

  const state: StopFinderState = tagged.routeKey === routeKey ? tagged : { status: "idle" };
  const category = state.status === "idle" ? null : state.category;

  const pickCategory = useCallback((next: StopCategory) => void search(next, at), [search, at]);
  const setAt = useCallback(
    (next: "halfway" | number) => {
      setAtState(next);
      if (category) void search(category, next);
    },
    [search, category],
  );
  const retry = useCallback(() => {
    if (category) void search(category, at);
  }, [search, category, at]);
  const clear = useCallback(() => {
    abort.current?.abort();
    setTagged({ status: "idle", routeKey: null });
  }, []);

  useEffect(() => () => abort.current?.abort(), []);

  return { state, at, pickCategory, setAt, retry, clear };
}
