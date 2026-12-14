import type { ShareTimer } from "@pinpoint/core/share-timer";

/** This browser's sharing choices for each room, kept in localStorage. */

const timerKey = (roomId: string) => `pinpoint:share-timer:${roomId}`;

export function loadShareTimer(roomId: string): ShareTimer {
  try {
    const raw = window.localStorage.getItem(timerKey(roomId));
    if (!raw) return null;
    const t = JSON.parse(raw) as ShareTimer;
    if (t?.kind === "arrive") return t;
    if (t?.kind === "for" && typeof t.until === "number" && typeof t.label === "string") return t;
  } catch {}
  return null;
}

export function saveShareTimer(roomId: string, timer: ShareTimer) {
  try {
    if (timer) window.localStorage.setItem(timerKey(roomId), JSON.stringify(timer));
    else window.localStorage.removeItem(timerKey(roomId));
  } catch {}
}

const approximateKey = (roomId: string) => `pinpoint:approximate:${roomId}`;

export function loadApproximate(roomId: string): boolean {
  try {
    return window.localStorage.getItem(approximateKey(roomId)) === "1";
  } catch {
    return false;
  }
}

export function saveApproximate(roomId: string, on: boolean) {
  try {
    if (on) window.localStorage.setItem(approximateKey(roomId), "1");
    else window.localStorage.removeItem(approximateKey(roomId));
  } catch {}
}
