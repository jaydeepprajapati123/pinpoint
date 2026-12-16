import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import * as Location from "expo-location";
import * as Speech from "expo-speech";
import Storage from "expo-sqlite/kv-store";
import { AppState, Platform } from "react-native";
import type { Fix } from "@pinpoint/core/geo/throttle";
import { LocateError } from "@pinpoint/core/geo/locate-error";
import type { TripDevice } from "@pinpoint/core/use-trip";
import type { SosPosition } from "@pinpoint/core/sos";
import { askForLocation, LocationBlockedError } from "./background-sharing";
import { fixFromPhone } from "./fix";

const KEEP_AWAKE_TAG = "pinpoint-navigation";
const MUTE_KEY = "pinpoint:nav-muted";
/** Good enough to start a route from without waiting for a new fix. */
const RECENT_FIX = { maxAge: 30_000, requiredAccuracy: 100 };
const LOCATE_TIMEOUT_MS = 20_000;
/** Slower than this (m/s) the phone's heading is noise, and Android reports north when it doesn't know. */
const MIN_SPEED_FOR_HEADING = 0.6;

const NO_POSITION = "Couldn't get your location. Check that location is turned on for this phone.";

/** Prompts are in English whatever the phone's language. Android wants the language alone. */
const VOICE = { language: Platform.OS === "ios" ? "en-US" : "en" };

async function requireLocation({ precise }: { precise: boolean }) {
  const permission = await askForLocation();
  if (precise && permission.android?.accuracy === "coarse") {
    throw new LocateError("Navigation needs your precise location. Allow it for Pinpoint in your phone's settings.");
  }
  if (!(await Location.hasServicesEnabledAsync())) {
    throw new LocateError("Location is turned off on this phone. Turn it on, then try again.");
  }
}

const timeout = () =>
  new Promise<never>((_, reject) =>
    setTimeout(
      () => reject(new LocateError("Finding your location took too long. Try again, ideally outdoors or near a window.")),
      LOCATE_TIMEOUT_MS,
    ),
  );

const messageOf = (err: unknown) => (err instanceof LocateError ? err.message : NO_POSITION);

const navigationFix = (location: Location.LocationObject): Fix => {
  const fix = fixFromPhone(location);
  return { ...fix, heading: (fix.speed ?? 0) >= MIN_SPEED_FOR_HEADING ? fix.heading : null };
};

/** A recent position if there is one, otherwise a new one. */
async function currentPosition() {
  await requireLocation({ precise: false });
  const recent = await Location.getLastKnownPositionAsync(RECENT_FIX);
  return recent ?? (await Promise.race([Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }), timeout()]));
}

/** Where you are for an SOS: rather an old position than none. */
export async function locateForSos(): Promise<SosPosition> {
  let location: Location.LocationObject;
  try {
    location = await currentPosition();
  } catch (err) {
    const last = err instanceof LocationBlockedError ? null : await Location.getLastKnownPositionAsync().catch(() => null);
    if (!last) throw new LocateError(messageOf(err));
    location = last;
  }
  const { latitude: lat, longitude: lng, accuracy } = location.coords;
  return { lat, lng, accuracy };
}

/** Position, voice and screen for directions and navigation, from the phone. */
export const phoneDevice: TripDevice = {
  async locate() {
    try {
      const { coords } = await currentPosition();
      return { lat: coords.latitude, lng: coords.longitude };
    } catch (err) {
      throw new LocateError(messageOf(err));
    }
  },

  watch(onFix, onError) {
    let stopped = false;
    let starting = false;
    let subscription: Location.LocationSubscription | null = null;

    const start = async () => {
      if (stopped || starting || subscription) return;
      starting = true;
      try {
        await requireLocation({ precise: true });
        const started = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.BestForNavigation, timeInterval: 1_000, distanceInterval: 0 },
          (location) => {
            if (!stopped) onFix(navigationFix(location));
          },
          () => {
            if (!stopped) onError(NO_POSITION);
          },
        );
        if (stopped) started.remove();
        else subscription = started;
      } catch (err) {
        if (!stopped) onError(messageOf(err));
      } finally {
        starting = false;
      }
    };
    void start();
    // Back from the phone's settings, where location may have been allowed.
    const returning = AppState.addEventListener("change", (state) => {
      if (state === "active") void start();
    });

    return () => {
      stopped = true;
      returning.remove();
      subscription?.remove();
    };
  },

  speak(text) {
    void Speech.stop();
    Speech.speak(text, VOICE);
  },

  stopSpeaking() {
    void Speech.stop();
  },

  keepAwake() {
    activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});
    return () => void deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => {});
  },

  loadMuted: () => Storage.getItemSync(MUTE_KEY) === "1",
  saveMuted: (muted) => Storage.setItemSync(MUTE_KEY, muted ? "1" : "0"),
};
