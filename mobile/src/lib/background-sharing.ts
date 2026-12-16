import * as Battery from "expo-battery";
import * as Location from "expo-location";
import Storage from "expo-sqlite/kv-store";
import * as TaskManager from "expo-task-manager";
import { AppState, PermissionsAndroid, Platform } from "react-native";
import { SEND_POLICY, type Fix } from "@pinpoint/core/geo/throttle";
import { sendBattery, sendLocation, setSharing } from "@pinpoint/core/locations";
import { getSupabase } from "@pinpoint/core/platform";
import { LocateError } from "@pinpoint/core/geo/locate-error";
import { readBattery } from "./battery";
import { createBatteryReport } from "./battery-report";
import { fixFromPhone } from "./fix";
import { createShareEngine, type Share } from "./share-engine";
import { newStats, recordFailed, recordSent, type ShareStats } from "./share-stats";

/**
 * Sends this phone's position to every room with sharing on, including while the app is in the
 * background or the phone is locked. The list of rooms is stored on the device rather than held by a
 * screen, because the system can run the task below without opening one.
 */

const TASK = "pinpoint-share-location";
const SHARES_KEY = "pinpoint:shares";
const STATS_KEY = "pinpoint:share-stats";

// --- Stored state -----------------------------------------------------------------------------

const listeners = new Set<() => void>();
const changed = () => listeners.forEach((listener) => listener());

/** For useSyncExternalStore. */
export function subscribeSharing(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function cached<T>(key: string, fallback: T) {
  let value: T | undefined;
  return {
    get(): T {
      if (value === undefined) {
        const raw = Storage.getItemSync(key);
        value = raw ? (JSON.parse(raw) as T) : fallback;
      }
      return value;
    },
    set(next: T) {
      value = next;
      Storage.setItemSync(key, JSON.stringify(next));
      changed();
    },
  };
}

const shares = cached<Share[]>(SHARES_KEY, []);
const stats = cached<ShareStats | null>(STATS_KEY, null);

export const getShares = shares.get;
export const getShareStats = stats.get;

/** This phone's latest exact position while sharing, so your own marker doesn't wait for the server. */
let lastFix: Fix | null = null;
export const getLastFix = () => lastFix;

const updateStats = (update: (s: ShareStats) => ShareStats) => {
  const current = stats.get();
  if (current) stats.set(update(current));
};

const batteryLevel = async () => {
  const level = await Battery.getBatteryLevelAsync().catch(() => -1);
  return level >= 0 ? level : null;
};

// --- The task ---------------------------------------------------------------------------------

async function stopOnServer(roomId: string) {
  const { data } = await getSupabase().auth.getSession();
  if (!data.session) throw new Error("No session: can't turn sharing off yet.");
  await setSharing(roomId, data.session.user.id, false);
}

const engine = createShareEngine({
  loadShares: shares.get,
  saveShares: shares.set,
  send: sendLocation,
  stopOnServer,
  onSent: () => updateStats((s) => recordSent(s, Date.now(), AppState.currentState !== "active")),
  onFailed: (message) => updateStats((s) => recordFailed(s, message)),
  now: Date.now,
});

const batteryReport = createBatteryReport(sendBattery);

// Must run when the JS bundle loads, not inside a component: index.ts imports this file first.
TaskManager.defineTask<{ locations: Location.LocationObject[] }>(TASK, async ({ data, error }) => {
  if (error) {
    updateStats((s) => recordFailed(s, error.message));
    return;
  }
  const fixes = data.locations.map(fixFromPhone);
  lastFix = fixes.at(-1) ?? lastFix;
  const level = await batteryLevel();
  updateStats((s) => ({ ...s, fixes: s.fixes + fixes.length, battery: level ?? s.battery }));
  await engine.handle(fixes);
  if (shares.get().length === 0) return stopUpdates();
  const battery = await readBattery();
  if (battery) await batteryReport.report(shares.get().map((s) => s.roomId), battery);
});

// --- Starting and stopping --------------------------------------------------------------------

async function startUpdates() {
  if (await Location.hasStartedLocationUpdatesAsync(TASK)) return;
  await Location.startLocationUpdatesAsync(TASK, {
    accuracy: Location.Accuracy.High,
    // Keep fixes coming while standing still, so the engine can send its heartbeat and roommates
    // still see this person as live.
    timeInterval: SEND_POLICY.heartbeatMs / 3,
    distanceInterval: 0,
    pausesUpdatesAutomatically: false,
    showsBackgroundLocationIndicator: true,
    foregroundService: {
      notificationTitle: "Sharing your location",
      notificationBody: "People in your room can see where you are. Open Pinpoint to stop.",
      notificationColor: "#0074F2",
      killServiceOnDestroy: false,
    },
  });
}

async function stopUpdates() {
  lastFix = null;
  changed();
  if (await Location.hasStartedLocationUpdatesAsync(TASK)) await Location.stopLocationUpdatesAsync(TASK);
}

export class LocationBlockedError extends LocateError {
  constructor() {
    super("Location access is off. Allow it for Pinpoint in your phone's settings, then try again.");
    this.name = "LocationBlockedError";
  }
}

/** Asks the person for access if they haven't decided yet. */
export async function askForLocation(): Promise<Location.LocationPermissionResponse> {
  const permission = await Location.requestForegroundPermissionsAsync();
  if (!permission.granted) throw new LocationBlockedError();
  return permission;
}

async function askPermissions() {
  // "While using the app" is enough: sharing always starts from a visible screen, and Android keeps it
  // alive with a notification.
  await askForLocation();
  // Optional: without it Android hides the "Sharing your location" notification, but sharing works.
  if (Platform.OS === "android" && Number(Platform.Version) >= 33) {
    await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
  }
}

export async function startSharing(share: Share, userId: string): Promise<void> {
  await askPermissions();
  await setSharing(share.roomId, userId, true);
  if (shares.get().length === 0) stats.set(newStats(Date.now(), await batteryLevel()));
  engine.forget(share.roomId);
  batteryReport.forget(share.roomId);
  shares.set([...shares.get().filter((s) => s.roomId !== share.roomId), share]);
  try {
    await startUpdates();
  } catch (err) {
    // Don't leave the room thinking this person is sharing when the phone refused.
    await stopSharing(share.roomId, userId).catch(() => {});
    throw err;
  }
}

/** Changes the timer or precision of sharing that's already on. */
export async function updateShare(roomId: string, patch: Partial<Omit<Share, "roomId">>): Promise<void> {
  shares.set(shares.get().map((s) => (s.roomId === roomId ? { ...s, ...patch } : s)));
  // Switching precision must replace the position roommates see now, not at the next movement.
  engine.forget(roomId);
  if (lastFix) await engine.handle([lastFix]);
}

/** Stops sending first, so nothing goes out even if the server can't be reached. */
export async function stopSharing(roomId: string, userId: string): Promise<void> {
  shares.set(shares.get().filter((s) => s.roomId !== roomId));
  if (shares.get().length === 0) await stopUpdates();
  await setSharing(roomId, userId, false);
}

/**
 * Runs before the session ends: each room is told while the session still works. Never throws, so being
 * offline can't stop someone from signing out.
 */
export async function stopAllSharing(): Promise<void> {
  const rooms = shares.get().map((s) => s.roomId);
  if (rooms.length === 0) return;
  shares.set([]);
  await Promise.allSettled([stopUpdates(), ...rooms.map(stopOnServer)]);
}

/** Ends timed sharing even when the phone can't get a position. Called now and then while the app is open. */
export async function endExpiredSharing(): Promise<void> {
  if (shares.get().length === 0) return;
  await engine.endExpired();
  if (shares.get().length === 0) await stopUpdates();
}

/** Ends sharing that was meant to last until you arrive. Tried again later if the server can't be reached. */
export async function finishSharing(roomId: string): Promise<void> {
  shares.set(shares.get().map((s) => (s.roomId === roomId ? { ...s, until: Date.now(), untilArrival: false } : s)));
  await endExpiredSharing();
}

/** On opening the app: the phone may have restarted or killed the task while sharing was on. */
export async function resumeSharing(): Promise<void> {
  await endExpiredSharing();
  if (shares.get().length === 0) return stopUpdates();
  const { granted } = await Location.getForegroundPermissionsAsync();
  if (granted) await startUpdates();
}
