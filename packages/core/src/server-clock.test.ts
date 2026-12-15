import { beforeEach, describe, expect, it, vi } from "vitest";

const SERVER = Date.parse("2026-12-15T10:00:00Z");
/** The `Date` header: whole seconds only. */
const header = (ms: number) => new Date(ms).toUTCString();

let clock: typeof import("./server-clock");
beforeEach(async () => {
  vi.resetModules();
  clock = await import("./server-clock");
});

/** A response made at server time `at`, on a device whose clock is `fast` ms ahead. */
const respond = (at: number, fast: number, { up = 50, down = 50 } = {}) =>
  clock.measureServerClock(header(at), at - up + fast, at + down + fast);

describe("server clock", () => {
  it("leaves a correct clock alone, however slow the response", () => {
    respond(SERVER, 0);
    respond(SERVER + 999, 0);
    respond(SERVER + 5_500, 0, { up: 8_000, down: 12_000 });
    expect(clock.getServerClockOffset()).toBe(0);
  });

  it.each([60_000, -60_000, 3 * 60 * 60_000])("corrects a clock that is %i ms ahead", (fast) => {
    respond(SERVER + 400, fast);
    // Within the header's one second and the time the response took.
    expect(Math.abs(clock.getServerClockOffset() + fast)).toBeLessThanOrEqual(1_100);
    expect(Math.abs(clock.toDeviceTime(SERVER) - (SERVER + fast))).toBeLessThanOrEqual(1_100);
    expect(clock.toServerTime(clock.toDeviceTime(SERVER))).toBe(SERVER);
  });

  it("isn't thrown off by a slow response after a good one", () => {
    respond(SERVER, 60_000);
    const measured = clock.getServerClockOffset();
    respond(SERVER + 30_000, 60_000, { up: 10_000, down: 10_000 });
    expect(clock.getServerClockOffset()).toBe(measured);
  });

  it("follows when the device's clock is put right", () => {
    respond(SERVER, 60_000);
    respond(SERVER + 10_000, 0);
    expect(Math.abs(clock.getServerClockOffset())).toBeLessThanOrEqual(1_100);
  });

  it("ignores responses that say nothing useful", () => {
    const listener = vi.fn();
    clock.subscribeServerClock(listener);
    clock.measureServerClock(null, SERVER, SERVER);
    clock.measureServerClock("not a date", SERVER, SERVER);
    // Set back an hour while waiting.
    clock.measureServerClock(header(SERVER), SERVER, SERVER - 60 * 60_000);
    expect(clock.getServerClockOffset()).toBe(0);
    expect(listener).not.toHaveBeenCalled();
  });

  it("tells subscribers only when the offset changes", () => {
    const listener = vi.fn();
    const unsubscribe = clock.subscribeServerClock(listener);
    respond(SERVER, 60_000);
    respond(SERVER, 60_000);
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    respond(SERVER, 0);
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
