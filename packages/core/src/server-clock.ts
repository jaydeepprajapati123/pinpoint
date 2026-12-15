/**
 * How far this device's clock is from the server's. Positions, pins and rooms carry server times, so on
 * a device whose clock is a minute fast everyone would look a minute out of date.
 *
 * Measured from the `Date` header on ordinary Supabase responses, so it costs no extra requests.
 */

/** Server time minus device time, ms. Stays 0 while the device's clock agrees with the server. */
let offset = 0;
const listeners = new Set<() => void>();

export const getServerClockOffset = () => offset;

export function subscribeServerClock(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export const toServerTime = (deviceMs: number) => deviceMs + offset;
export const toDeviceTime = (serverMs: number) => serverMs - offset;

/**
 * Learns from one response: it was made between `sentAt` and `receivedAt` (device clock), during the
 * second that `date` names. The offset only moves when it's outside what that allows, so a slow
 * response can't throw it off.
 */
export function measureServerClock(date: string | null, sentAt: number, receivedAt: number) {
  const second = date ? Date.parse(date) : NaN;
  if (Number.isNaN(second)) return;
  const min = second - receivedAt;
  const max = second + 1000 - sentAt;
  // The device's clock was set back while waiting.
  if (min > max) return;
  const next = Math.min(Math.max(offset, min), max);
  if (next === offset) return;
  offset = next;
  listeners.forEach((listener) => listener());
}

/** `fetch` for the Supabase client. Browsers may read `Date` on data requests, not on sign-in ones. */
export const fetchWithServerClock: typeof fetch = async (input, init) => {
  const sentAt = Date.now();
  const response = await fetch(input, init);
  measureServerClock(response.headers.get("date"), sentAt, Date.now());
  return response;
};
