"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { stragglers, type ConvoyStatus } from "@pinpoint/core/convoy";
import { friendlyError } from "@pinpoint/core/errors";
import { freshEtas, shouldResendEta, type EtaShare } from "@pinpoint/core/eta";
import type { LatLng } from "@pinpoint/core/geo/distance";
import type { Notify } from "@pinpoint/core/notify";
import type { Pin } from "@pinpoint/core/pins";
import type { ConvoyLead } from "@pinpoint/core/presence";
import { MAX_VIA, type TravelMode } from "@pinpoint/core/routing/types";
import type { StopCategory } from "@pinpoint/core/stops/categories";
import { createStopPin } from "@pinpoint/core/stops/pin";
import type { StopSuggestion } from "@pinpoint/core/stops/types";
import { isPickUp, useDirections, type RouteStop } from "@pinpoint/core/use-directions";
import { useNavigation, type NavigationDevice } from "@pinpoint/core/use-navigation";
import type { RoomLive } from "@pinpoint/core/use-room-channel";
import { useStopFinder } from "@pinpoint/core/use-stop-finder";

/** At most one "falling behind" warning per person in this time. */
const BEHIND_ALERT_EVERY_MS = 5 * 60_000;

/** What a trip needs from the browser or the phone. Keep it the same object between renders. */
export type TripDevice = NavigationDevice & {
  /** Where you are now; rejects with a `LocateError` that says why it can't. */
  locate: () => Promise<LatLng>;
};

export type ConvoyInvite = { userId: string; leaderName: string; pinTitle: string };

/**
 * Your trip to a pin: directions, stops on the way and turn-by-turn navigation, and what the room sees
 * of it (your arrival time and the convoy you lead), next to what the others share of theirs.
 */
export function useTrip({
  roomId,
  userId,
  memberIds,
  live,
  now,
  sharing,
  approximate,
  myPosition,
  nameOf,
  device,
  notify,
}: {
  roomId: string;
  userId: string;
  memberIds: string[];
  live: RoomLive;
  now: number;
  /** You share your location with the room. */
  sharing: boolean;
  /** …but only a ~500 m area, so your arrival time stays private too. */
  approximate: boolean;
  /** Your exact position while sharing; otherwise the device is asked once. */
  myPosition: LatLng | null;
  nameOf: (userId: string) => string;
  device: TripDevice;
  notify: Notify;
}) {
  const { pins, presence, shareEta, updatePresence, applyPin } = live;
  const pinById = useMemo(() => new Map(pins.map((p) => [p.id, p])), [pins]);

  // --- Directions ---
  const directions = useDirections(myPosition, device.locate);
  const { state, mode, start, close: closeDirections, removeStop } = directions;
  const targetId = state.status === "idle" ? null : state.target.pinId;
  const target = targetId ? pinById.get(targetId) : undefined;

  /** Directions to a pin; `travelMode` and `pickUps` are for following a plan made with others. */
  const directionsTo = useCallback(
    (pin: Pin, travelMode?: TravelMode, pickUps?: RouteStop[]) =>
      start({ pinId: pin.id, title: pin.title, lat: pin.lat, lng: pin.lng }, travelMode, pickUps),
    [start],
  );

  // The pin you're heading to (or a stop) was deleted, or made private by someone else.
  const targetGone = targetId !== null && !target;
  const missingStop =
    state.status === "idle" ? undefined : state.stops.find((s) => !isPickUp(s.pinId) && !pinById.has(s.pinId))?.pinId;
  useEffect(() => {
    if (targetGone) {
      closeDirections();
      notify("The pin you were getting directions to was removed.");
    } else if (missingStop) {
      removeStop(missingStop);
      notify("A stop on your route was removed, so the route was updated.");
    }
  }, [targetGone, missingStop, closeDirections, removeStop, notify]);

  // --- Stops on the way ---
  // Suggestions belong to the current route (its nonce); a new route clears them.
  const ready = state.status === "ready" ? state : null;
  const finderRoute = useMemo(
    () =>
      ready && {
        from: ready.from,
        to: ready.target,
        via: ready.stops.map(({ lat, lng }) => ({ lat, lng })),
        mode,
      },
    [ready, mode],
  );
  const finder = useStopFinder(finderRoute, ready?.nonce ?? null);
  const [addingStopId, setAddingStopId] = useState<string | null>(null);

  /** Saves a suggestion as a pin (shared if the destination is shared) and routes through it. */
  const addStop = async (suggestion: StopSuggestion, category: StopCategory) => {
    if (!ready || addingStopId) return;
    setAddingStopId(suggestion.id);
    try {
      const pin = await createStopPin(roomId, suggestion, category, ready.target.title, target?.visibility ?? "private");
      applyPin(pin);
      directions.addStop({ pinId: pin.id, title: pin.title, lat: pin.lat, lng: pin.lng });
      notify(
        pin.visibility === "room"
          ? `Added ${pin.title}. It's pinned for everyone, like the destination.`
          : `Added ${pin.title} to your route and pinned it (only you can see it).`,
        "success",
      );
    } catch (err) {
      notify(friendlyError(err), "error");
    } finally {
      setAddingStopId(null);
    }
  };

  // --- Navigation ---
  // While re-routing, directions are briefly "loading": keep going on the previous route until then.
  const [navigating, setNavigating] = useState(false);
  const [lastReady, setLastReady] = useState(ready);
  if (ready && ready !== lastReady) setLastReady(ready);
  // The trip was called off (its pin was deleted): don't drive off on the next one by itself.
  if (navigating && state.status === "idle") setNavigating(false);
  const navActive = navigating && state.status !== "idle" && lastReady !== null;
  const navRoute = navActive ? (ready ?? lastReady) : null;
  const { view, muted, toggleMute } = useNavigation({
    active: navActive,
    route: navRoute?.route ?? null,
    nonce: navRoute?.nonce ?? null,
    mode,
    destinationTitle: navRoute?.target.title ?? "",
    stops: navRoute?.stops ?? [],
    onReroute: directions.reroute,
    device,
  });
  const arrived = navActive && view.status === "arrived";
  const progress = view.status === "active" ? view.progress : null;

  const startNavigation = useCallback(() => setNavigating(true), []);
  /** Back to the directions, or to the room once you're there. */
  const stopNavigation = () => {
    setNavigating(false);
    if (arrived) closeDirections();
  };

  // --- Arrival times ---
  /** The others' arrival times, for pins you can see. Old estimates drop out as `now` moves on. */
  const etas = useMemo(() => {
    const entries = Object.entries(freshEtas(live.etas, now)).filter(
      ([id, eta]) => id !== userId && memberIds.includes(id) && pinById.has(eta.pinId),
    );
    return Object.fromEntries(entries) as Record<string, EtaShare>;
  }, [live.etas, memberIds, pinById, userId, now]);

  // Yours is shared while you navigate to a shared pin, if you're also sharing your exact location.
  const etaPinId =
    navActive && navRoute && sharing && !approximate && target?.visibility === "room" ? navRoute.target.pinId : null;
  const sentEta = useRef<EtaShare | null>(null);
  useEffect(() => {
    const at = Date.now();
    const next: EtaShare | null =
      etaPinId && progress
        ? {
            pinId: etaPinId,
            arriveAt: at + progress.remainingS * 1000,
            remainingM: Math.round(progress.remainingM),
            mode,
            sentAt: at,
          }
        : null;
    if (!shouldResendEta(sentEta.current, next)) return;
    sentEta.current = next;
    shareEta(next);
  }, [etaPinId, progress, mode, shareEta]);

  // --- Convoy: lead the room to the pin you're navigating to ---
  // Published only while your arrival time is shared, since that's what the others follow.
  const [leading, setLeading] = useState(false);
  if (leading && state.status === "idle") setLeading(false);
  const leadBlocked =
    target?.visibility !== "room"
      ? "Only for pins shared with the room."
      : !sharing
        ? "Turn on location sharing to lead a convoy."
        : approximate
          ? "Switch to exact location sharing to lead a convoy."
          : null;
  const changeLeading = useCallback(
    (on: boolean) => {
      setLeading(on);
      if (on) notify("The room will be invited when you start navigating.");
    },
    [notify],
  );
  const convoyStartedAt = useRef(0);
  const convoyKey = leading && etaPinId ? `${etaPinId}|${mode}` : null;
  useEffect(() => {
    if (!convoyKey) {
      convoyStartedAt.current = 0;
      updatePresence({ convoy: undefined });
      return;
    }
    if (!convoyStartedAt.current) convoyStartedAt.current = Date.now();
    const [pinId, leadMode] = convoyKey.split("|") as [string, ConvoyLead["mode"]];
    updatePresence({ convoy: { pinId, mode: leadMode, startedAt: convoyStartedAt.current } });
  }, [convoyKey, updatePresence]);

  // As leader: warn when someone heading to the same pin falls far behind.
  const behindAlerted = useRef(new Map<string, number>());
  useEffect(() => {
    if (!convoyKey || !sentEta.current) return;
    const at = Date.now();
    for (const { userId: id, lagS } of stragglers(userId, { ...etas, [userId]: sentEta.current })) {
      if (at - (behindAlerted.current.get(id) ?? 0) < BEHIND_ALERT_EVERY_MS) continue;
      behindAlerted.current.set(id, at);
      notify(`${nameOf(id)} is falling behind (about ${Math.round(lagS / 60)} min)`, "warning");
    }
  }, [convoyKey, etas, userId, nameOf, notify]);

  // Invitations to others' convoys, unless you're already heading there or dismissed them.
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(new Set());
  const invites = useMemo<ConvoyInvite[]>(
    () =>
      memberIds.flatMap((id) => {
        const convoy = id === userId ? undefined : presence[id]?.convoy;
        const pin = convoy && pinById.get(convoy.pinId);
        if (!convoy || !pin || targetId === pin.id || dismissed.has(`${id}:${convoy.startedAt}`)) return [];
        return [{ userId: id, leaderName: nameOf(id), pinTitle: pin.title }];
      }),
    [memberIds, presence, pinById, userId, targetId, dismissed, nameOf],
  );
  const joinConvoy = (leaderId: string) => {
    const convoy = presence[leaderId]?.convoy;
    const pin = convoy && pinById.get(convoy.pinId);
    if (!convoy || !pin) return;
    directionsTo(pin, convoy.mode);
    notify(
      sharing
        ? `Joined ${nameOf(leaderId)}'s convoy. Press Start to navigate; they'll see your ETA.`
        : `Joined ${nameOf(leaderId)}'s convoy. Share your location so they can see your ETA.`,
    );
  };
  const dismissInvite = (leaderId: string) =>
    setDismissed((prev) => new Set(prev).add(`${leaderId}:${presence[leaderId]?.convoy?.startedAt}`));

  /** Where you are relative to the convoy you lead or follow, while navigating. */
  const convoyStatus = useMemo<ConvoyStatus | null>(() => {
    if (!navRoute || !progress) return null;
    const pinId = navRoute.target.pinId;
    const mine = progress.remainingM;
    if (convoyKey) {
      const last = Object.entries(etas)
        .filter(([, eta]) => eta.pinId === pinId)
        .map(([id, eta]) => ({ id, behindM: eta.remainingM - mine }))
        .sort((a, b) => b.behindM - a.behindM)
        .at(0);
      return { role: "leading", otherId: last?.id ?? null, gapM: last ? -last.behindM : null };
    }
    const leaderId = memberIds.find((id) => id !== userId && presence[id]?.convoy?.pinId === pinId);
    if (!leaderId) return null;
    const eta = etas[leaderId];
    return { role: "following", otherId: leaderId, gapM: eta?.pinId === pinId ? mine - eta.remainingM : null };
  }, [navRoute, progress, convoyKey, etas, memberIds, userId, presence]);

  return {
    directions,
    directionsTo,
    /** The current route, once there is one. */
    ready,
    finder,
    canAddStop: ready !== null && ready.stops.length < MAX_VIA,
    addingStopId,
    addStop,
    navigation: {
      active: navActive,
      route: navRoute,
      view,
      arrived,
      muted,
      toggleMute,
      start: startNavigation,
      stop: stopNavigation,
    },
    etas,
    /** Your arrival time is visible to the room. */
    sharingEta: etaPinId !== null,
    convoy: {
      leading,
      /** Why you can't lead a convoy to this pin, or null if you can. */
      leadBlocked,
      changeLeading,
      invites,
      join: joinConvoy,
      dismiss: dismissInvite,
      status: convoyStatus,
    },
  };
}

export type Trip = ReturnType<typeof useTrip>;
