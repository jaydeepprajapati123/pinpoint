"use client";

import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import type { Fix } from "@pinpoint/core/geo/throttle";
import type { LatLng } from "@pinpoint/core/geo/distance";
import {
  announceDistances,
  offRouteThreshold,
  prepareRoute,
  progressAt,
  remainingLine,
  snapToRoute,
  spokenInstruction,
  travelledLine,
  type PreparedRoute,
  type Progress,
  type Snap,
} from "@pinpoint/core/navigation/progress";
import type { Route, TravelMode } from "@pinpoint/core/routing/types";

/** Consecutive off-route fixes before asking for a new route. */
const OFF_ROUTE_FIXES = 3;
/** Never re-route more often than this. */
const REROUTE_COOLDOWN_MS = 12_000;

/** What navigation needs from the browser or the phone. Keep it the same object between renders. */
export type NavigationDevice = {
  /** Follows your position closely until the returned function is called. `onError` gets a readable reason. */
  watch: (onFix: (fix: Fix) => void, onError: (message: string) => void) => () => void;
  /** Says this now, instead of anything still being said. */
  speak: (text: string) => void;
  stopSpeaking: () => void;
  /** Keeps the screen on until the returned function is called. */
  keepAwake: () => () => void;
  loadMuted: () => boolean;
  saveMuted: (muted: boolean) => void;
};

export type NavStop = { pinId: string; title: string; lat: number; lng: number };

export type NavigationView = {
  status: "waiting" | "active" | "arrived";
  /** Where to draw you: on the line while you're on route, the raw GPS fix otherwise. */
  puck: (LatLng & { bearing: number }) | null;
  progress: Progress | null;
  remaining: [number, number][];
  travelled: [number, number][];
  offRoute: boolean;
  rerouting: boolean;
  speedKmh: number | null;
  error: string | null;
};

/**
 * Turn-by-turn navigation along the current route while `active`: follows the device's position, works
 * out the next maneuver, speaks prompts, keeps the screen awake, and asks for a new route (through
 * the stops you haven't reached yet) when you leave the line.
 */
export function useNavigation({
  active,
  route,
  nonce,
  mode,
  destinationTitle,
  stops,
  onReroute,
  device,
}: {
  active: boolean;
  route: Route | null;
  /** Changes with every new route. */
  nonce: number | null;
  mode: TravelMode;
  destinationTitle: string;
  stops: NavStop[];
  onReroute: (from: LatLng, remainingStops: NavStop[]) => void;
  device: NavigationDevice;
}) {
  const prepared = useMemo(() => (route ? prepareRoute(route) : null), [route]);
  /** Latest position, snapped onto the route that was current when it arrived. */
  const [sample, setSample] = useState<{ fix: Fix; snap: Snap | null; on: PreparedRoute | null } | null>(null);
  const [watchError, setWatchError] = useState<string | null>(null);
  const preparedRef = useRef(prepared);
  useEffect(() => {
    preparedRef.current = prepared;
  }, [prepared]);
  const [muted, setMuted] = useState(device.loadMuted);
  const [rerouteFor, setRerouteFor] = useState<{ nonce: number | null; at: number } | null>(null);

  const hint = useRef<number | undefined>(undefined);
  const offCount = useRef(0);
  const lastReroute = useRef(0);
  const spoken = useRef(new Set<string>());
  const lastLeg = useRef(0);

  const speak = useCallback(
    (text: string) => {
      if (!muted) device.speak(text);
    },
    [muted, device],
  );

  const toggleMute = useCallback(() => {
    setMuted(!muted);
    device.saveMuted(!muted);
    if (!muted) device.stopSpeaking();
  }, [muted, device]);

  // Follow your position while navigating (independent of sharing with the room).
  useEffect(() => {
    if (!active) return;
    const stop = device.watch((fix) => {
      const on = preparedRef.current;
      setSample({ fix, snap: on ? snapToRoute(on, fix, hint.current) : null, on });
      setWatchError(null);
    }, setWatchError);
    return () => {
      stop();
      setSample(null);
      setWatchError(null);
    };
  }, [active, device]);

  // Keep the screen on, like a sat-nav.
  useEffect(() => (active ? device.keepAwake() : undefined), [active, device]);

  // A new route: start fresh from wherever it begins.
  useEffect(() => {
    hint.current = undefined;
    offCount.current = 0;
    spoken.current = new Set();
  }, [nonce]);

  // Stop talking when navigation ends.
  useEffect(() => {
    if (!active) return;
    lastLeg.current = 0;
    return () => device.stopSpeaking();
  }, [active, device]);

  const fix = active ? (sample?.fix ?? null) : null;
  const error = active ? watchError : null;
  // A new route arrived since the last fix: snap that fix onto it until the next one comes.
  const snap = useMemo(
    () =>
      !sample || !prepared ? null : sample.on === prepared ? sample.snap : snapToRoute(prepared, sample.fix),
    [sample, prepared],
  );
  const progress = useMemo(() => (prepared && snap ? progressAt(prepared, snap.alongM) : null), [prepared, snap]);
  const threshold = offRouteThreshold(fix?.accuracy ?? null, mode);
  const offRoute = snap !== null && snap.offsetM > threshold;
  // Waiting for the new route; give up after a while (e.g. the request failed) so we can try again.
  const rerouting = rerouteFor !== null && rerouteFor.nonce === nonce && (fix?.at ?? 0) - rerouteFor.at < 15_000;

  const reroute = useEffectEvent((from: LatLng, legIndex: number) => {
    setRerouteFor({ nonce, at: Date.now() });
    lastReroute.current = Date.now();
    speak("Rerouting");
    onReroute(from, stops.slice(legIndex));
  });

  // React to each fix: remember progress, re-route, speak.
  useEffect(() => {
    if (!active || !snap || !progress || !fix) return;
    if (!offRoute) hint.current = snap.alongM;

    offCount.current = offRoute ? offCount.current + 1 : 0;
    if (
      offCount.current >= OFF_ROUTE_FIXES &&
      !rerouting &&
      Date.now() - lastReroute.current > REROUTE_COOLDOWN_MS
    ) {
      offCount.current = 0;
      reroute(fix, progress.legIndex);
      return;
    }

    if (progress.legIndex > lastLeg.current) {
      const reached = stops[lastLeg.current];
      lastLeg.current = progress.legIndex;
      if (reached) speak(`You've reached ${reached.title}`);
    }

    const said = spoken.current;
    if (progress.arrived) {
      if (!said.has("arrived")) {
        said.add("arrived");
        speak(`You have arrived at ${destinationTitle}`);
      }
      return;
    }
    if (!said.has("start")) {
      said.add("start");
      // Mark prompts we're already past so the first one isn't a stale "in 1 kilometre".
      speak(spokenInstruction(progress.step, progress.distanceToStepM, false));
      for (const d of announceDistances(mode)) {
        if (progress.distanceToStepM <= d) said.add(`${progress.stepIndex}:${d}`);
      }
      return;
    }
    const distances = announceDistances(mode);
    const due = distances.filter((d) => progress.distanceToStepM <= d && !said.has(`${progress.stepIndex}:${d}`));
    if (due.length > 0) {
      for (const d of due) said.add(`${progress.stepIndex}:${d}`);
      const smallest = Math.min(...due);
      const isNow = smallest === distances[distances.length - 1];
      speak(spokenInstruction(progress.step, progress.distanceToStepM, isNow));
    }
    // Only when a new fix (and so a new snap) arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snap]);

  const view: NavigationView = {
    status: !fix || !snap || !progress ? "waiting" : progress.arrived && progress.legIndex >= (route?.legs.length ?? 1) - 1 ? "arrived" : "active",
    puck: fix
      ? snap && !offRoute
        ? { ...snap.point, bearing: snap.bearing }
        : { lat: fix.lat, lng: fix.lng, bearing: fix.heading ?? snap?.bearing ?? 0 }
      : null,
    progress,
    remaining: prepared && snap ? remainingLine(prepared, snap) : (route?.coordinates ?? []),
    travelled: prepared && snap ? travelledLine(prepared, snap) : [],
    offRoute,
    rerouting,
    speedKmh: fix?.speed !== null && fix?.speed !== undefined ? Math.round(fix.speed * 3.6) : null,
    error,
  };

  return { view, muted, toggleMute };
}
