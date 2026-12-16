import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { useRouter } from "expo-router";
import { useEffect, useEffectEvent, useSyncExternalStore } from "react";
import { AppState, Linking, Platform } from "react-native";
import { friendlyError, isNotSetUp } from "@pinpoint/core/errors";
import { getSupabase } from "@pinpoint/core/platform";
import { registerPushToken, unregisterPushToken } from "@pinpoint/core/push-tokens";
import { pushPath, readPush } from "./push-data";

/**
 * Notifications for when the app is closed or the phone is locked. The database sends them; this
 * registers the phone, decides what to show while the app is open, and opens the right room on a tap.
 */

/**
 * "ask": the person hasn't decided. "blocked": only the phone's settings can turn them on. "failed":
 * allowed, but this phone couldn't be registered; `problem` says why.
 */
type PushState = { status: "unknown" | "on" | "ask" | "blocked" | "failed"; problem: string | null };

let state: PushState = { status: "unknown", problem: null };
const listeners = new Set<() => void>();
const setState = (status: PushState["status"], problem: string | null = null) => {
  if (state.status === status && state.problem === problem) return;
  state = { status, problem };
  listeners.forEach((listener) => listener());
};

export const usePushState = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );

// --- The room on screen -------------------------------------------------------------------------

type OpenRoom = { roomId: string; openChat: () => void };
let openRoom: OpenRoom | null = null;

/** The room on screen announces things itself, so its notifications are put away and not shown. */
export function useOpenRoom(roomId: string, openChat: () => void) {
  useEffect(() => {
    const room = { roomId, openChat };
    openRoom = room;
    void dismissFor(roomId);
    const returning = AppState.addEventListener("change", (next) => {
      if (next === "active") void dismissFor(roomId);
    });
    return () => {
      returning.remove();
      if (openRoom === room) openRoom = null;
    };
  }, [roomId, openChat]);
}

async function dismissFor(roomId: string) {
  const shown = await Notifications.getPresentedNotificationsAsync().catch(() => []);
  for (const notification of shown) {
    if (readPush(notification)?.roomId !== roomId) continue;
    await Notifications.dismissNotificationAsync(notification.request.identifier).catch(() => {});
  }
}

// Only asked while the app is on screen; otherwise the phone shows them by itself.
Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    const push = readPush(notification);
    // "active": with the phone locked, the open room can't announce anything.
    const seen = AppState.currentState === "active" && push !== null && push.roomId === openRoom?.roomId;
    const show = !seen;
    return { shouldShowBanner: show, shouldShowList: show, shouldPlaySound: show, shouldSetBadge: false };
  },
});

// --- Registering --------------------------------------------------------------------------------

/** The ids are in the notifications: Android doesn't show one whose channel doesn't exist. */
async function createChannels() {
  if (Platform.OS !== "android") return;
  const { AndroidImportance, AndroidNotificationVisibility } = Notifications;
  await Notifications.setNotificationChannelAsync("sos", {
    name: "SOS alerts",
    description: "Someone in your room needs help.",
    importance: AndroidImportance.MAX,
    vibrationPattern: [0, 500, 250, 500, 250, 500],
    lockscreenVisibility: AndroidNotificationVisibility.PUBLIC,
  });
  await Notifications.setNotificationChannelAsync("chat", {
    name: "Messages",
    importance: AndroidImportance.HIGH,
  });
  await Notifications.setNotificationChannelAsync("arrivals", {
    name: "Arrivals",
    description: "Someone arrived at a pin, or is safe after an SOS.",
    importance: AndroidImportance.DEFAULT,
  });
}

/** What this phone is registered as: its token, and for whom. */
let registered: { token: string; userId: string } | null = null;

async function sync() {
  try {
    await createChannels();
    const { granted, canAskAgain } = await Notifications.getPermissionsAsync();
    if (!granted) return setState(canAskAgain ? "ask" : "blocked");

    const { session } = (await getSupabase().auth.getSession()).data;
    if (!session) return;
    const projectId: string | undefined = Constants.expoConfig?.extra?.eas?.projectId;
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    if (registered?.token !== token || registered.userId !== session.user.id) {
      await registerPushToken(token);
      registered = { token, userId: session.user.id };
    }
    setState("on");
  } catch (err) {
    console.warn("Couldn't register for notifications:", err);
    setState("failed", isNotSetUp(err) ? friendlyError(err) : null);
  }
}

let queue = Promise.resolve();
/** Registers this phone for whoever is signed in, if they allowed notifications. One at a time. */
export const syncPush = () => (queue = queue.then(sync));

/** Asks for permission, or opens the settings once the phone no longer lets apps ask. */
export async function turnOnPush() {
  if (state.status === "blocked") return Linking.openSettings();
  if (state.status === "ask") await Notifications.requestPermissionsAsync().catch(() => {});
  await syncPush();
}

/** Before signing out or in as someone else. Never throws, so being offline can't get in the way. */
export async function forgetPhone() {
  const was = registered;
  registered = null;
  if (was) await unregisterPushToken(was.token).catch(() => {});
  // Still signed in after all, for example because of a wrong password.
  setTimeout(() => void syncPush(), 15_000);
}

// --- Taps ---------------------------------------------------------------------------------------

/** Opens the room of a notification the person tapped, also when that started the app. */
export function usePushTaps() {
  const router = useRouter();
  const response = Notifications.useLastNotificationResponse();

  const open = useEffectEvent((notification: Notifications.Notification) => {
    const push = readPush(notification);
    if (!push) return;
    if (openRoom?.roomId === push.roomId) {
      if (push.type === "chat") openRoom.openChat();
      return;
    }
    if (router.canDismiss()) router.dismissAll();
    router.push(pushPath(push));
  });
  useEffect(() => {
    if (!response) return;
    // Forget it, so that it isn't opened again the next time the app starts.
    Notifications.clearLastNotificationResponse();
    open(response.notification);
  }, [response]);
}
