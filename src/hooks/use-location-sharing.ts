"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { friendlyError } from "@pinpoint/core/errors";
import {
  WATCH_OPTIONS,
  geolocationErrorMessage,
  geolocationUnavailableReason,
  isPermissionDenied,
} from "@/lib/geo/geolocation";
import { approximateFix } from "@pinpoint/core/geo/approximate";
import { SEND_POLICY, shouldSend, toFix, type Fix } from "@pinpoint/core/geo/throttle";
import { sendLocation } from "@pinpoint/core/locations";

/**
 * While `enabled`, watches the device position and sends it to the room, throttled by
 * {@link shouldSend}. Returns the latest local fix (shown on the map without waiting for the
 * round trip) and any non-fatal location error.
 */
export function useLocationSharing({
  roomId,
  enabled,
  approximate = false,
  onPermissionDenied,
}: {
  roomId: string;
  enabled: boolean;
  /** Send a ~500 m grid position instead of the real one (the returned `fix` stays exact). */
  approximate?: boolean;
  onPermissionDenied: () => void;
}): { fix: Fix | null; error: string | null } {
  const [fix, setFix] = useState<Fix | null>(null);
  const [error, setError] = useState<string | null>(null);
  const permissionDenied = useEffectEvent(onPermissionDenied);

  useEffect(() => {
    if (!enabled || geolocationUnavailableReason()) return;

    let lastSent: Fix | null = null;
    let latest: Fix | null = null;
    let inFlight = false;
    let stopped = false;

    const send = (exact: Fix) => {
      const next = approximate ? approximateFix(exact) : exact;
      if (inFlight || !shouldSend(lastSent, next)) return;
      const previous = lastSent;
      lastSent = next;
      inFlight = true;
      sendLocation(roomId, next)
        .catch((err) => {
          // Retry with the next fix. "not_sharing" means sharing was turned off elsewhere; the room
          // state update that follows will stop this watcher.
          lastSent = previous;
          if (!stopped) console.warn("Couldn't send location:", friendlyError(err));
        })
        .finally(() => {
          inFlight = false;
        });
    };

    const onPosition = (position: GeolocationPosition) => {
      if (stopped) return;
      const next = toFix(position);
      latest = next;
      setFix(next);
      setError(null);
      send(next);
    };

    const onError = (err: GeolocationPositionError) => {
      if (stopped) return;
      if (isPermissionDenied(err)) permissionDenied();
      else setError(geolocationErrorMessage(err));
    };

    const watchId = navigator.geolocation.watchPosition(onPosition, onError, WATCH_OPTIONS);

    // watchPosition only fires when the position changes. Re-send the last fix now and then so
    // roommates can tell this member is still here.
    const heartbeat = window.setInterval(() => {
      if (latest) send({ ...latest, at: Date.now() });
    }, SEND_POLICY.heartbeatMs / 3);

    // Browsers pause location in background tabs; refresh as soon as the page is visible again.
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        navigator.geolocation.getCurrentPosition(onPosition, onError, WATCH_OPTIONS);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      stopped = true;
      navigator.geolocation.clearWatch(watchId);
      window.clearInterval(heartbeat);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [enabled, roomId, approximate]);

  return { fix: enabled ? fix : null, error: enabled ? error : null };
}
