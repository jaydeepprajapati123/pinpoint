import { toFix } from "@pinpoint/core/geo/throttle";
import { LocateError } from "@pinpoint/core/geo/locate-error";
import type { TripDevice } from "@pinpoint/core/use-trip";
import { geolocationErrorMessage, geolocationUnavailableReason, getCurrentPosition } from "@/lib/geo/geolocation";

const MUTE_KEY = "pinpoint:nav-muted";

const canSpeak = () => typeof window !== "undefined" && "speechSynthesis" in window;

/** Position, voice and screen for directions and navigation, from the browser. */
export const browserDevice: TripDevice = {
  async locate() {
    try {
      const { coords } = await getCurrentPosition({ enableHighAccuracy: true, maximumAge: 30_000, timeout: 20_000 });
      return { lat: coords.latitude, lng: coords.longitude };
    } catch (err) {
      throw new LocateError(geolocationUnavailableReason() ?? geolocationErrorMessage(err));
    }
  },

  watch(onFix, onError) {
    const unavailable = geolocationUnavailableReason();
    if (unavailable) {
      onError(unavailable);
      return () => {};
    }
    const id = navigator.geolocation.watchPosition(
      (position) => onFix(toFix(position)),
      (err) => onError(geolocationErrorMessage(err)),
      { enableHighAccuracy: true, maximumAge: 1_000, timeout: 20_000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  },

  speak(text) {
    if (!canSpeak()) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 1.02;
    window.speechSynthesis.speak(utterance);
  },

  stopSpeaking() {
    if (canSpeak()) window.speechSynthesis.cancel();
  },

  keepAwake() {
    if (!("wakeLock" in navigator)) return () => {};
    let lock: WakeLockSentinel | null = null;
    let released = false;
    // The browser drops the lock when the page is hidden, so ask again when it's back.
    const acquire = () => {
      if (document.visibilityState !== "visible") return;
      navigator.wakeLock
        .request("screen")
        .then((l) => {
          if (released) void l.release();
          else lock = l;
        })
        .catch(() => {});
    };
    acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      released = true;
      document.removeEventListener("visibilitychange", acquire);
      void lock?.release();
    };
  },

  loadMuted() {
    try {
      return typeof window !== "undefined" && window.localStorage.getItem(MUTE_KEY) === "1";
    } catch {
      return false;
    }
  },

  saveMuted(muted) {
    try {
      window.localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
    } catch {}
  },
};
