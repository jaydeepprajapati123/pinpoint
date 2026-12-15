import { describe, expect, it, vi } from "vitest";
import type { Fix } from "@pinpoint/core/geo/throttle";
import { createShareEngine, type Share } from "./share-engine";

const fixAt = (at: number, lat = 12.9): Fix => ({ lat, lng: 77.6, accuracy: 5, heading: 90, speed: 1, at });
const share = (roomId: string, extra: Partial<Share> = {}): Share => ({
  roomId,
  approximate: false,
  until: null,
  ...extra,
});

function setup(initial: Share[], overrides: { send?: () => Promise<boolean>; stop?: () => Promise<void> } = {}) {
  let shares = initial;
  let time = 0;
  const send = vi.fn<(roomId: string, fix: Fix) => Promise<boolean>>(overrides.send ?? (async () => true));
  const stopOnServer = vi.fn<(roomId: string) => Promise<void>>(overrides.stop ?? (async () => {}));
  const onFailed = vi.fn();
  const engine = createShareEngine({
    loadShares: () => shares,
    saveShares: (next) => (shares = next),
    send,
    stopOnServer,
    onSent: () => {},
    onFailed,
    now: () => time,
  });
  const setShares = (next: Share[]) => (shares = next);
  return { engine, send, stopOnServer, onFailed, shares: () => shares, setShares, setTime: (t: number) => (time = t) };
}

describe("share engine", () => {
  it("sends to every shared room, not just one", async () => {
    const t = setup([share("a"), share("b")]);
    await t.engine.handle([fixAt(0)]);
    expect(t.send.mock.calls.map(([room]) => room)).toEqual(["a", "b"]);
  });

  it("keeps someone who stands still live with a 15 s heartbeat", async () => {
    const t = setup([share("a")]);
    for (let at = 0; at <= 60_000; at += 5_000) await t.engine.handle([fixAt(at)]);
    expect(t.send.mock.calls.map(([, fix]) => fix.at)).toEqual([0, 15_000, 30_000, 45_000, 60_000]);
  });

  it("uses only the newest fix of a batch", async () => {
    const t = setup([share("a")]);
    await t.engine.handle([fixAt(1_000), fixAt(9_000), fixAt(5_000)]);
    expect(t.send).toHaveBeenCalledTimes(1);
    expect(t.send.mock.calls[0][1].at).toBe(9_000);
  });

  it("never sends the exact position of an approximate share", async () => {
    const t = setup([share("a", { approximate: true })]);
    await t.engine.handle([fixAt(0)]);
    const sent = t.send.mock.calls[0][1];
    expect(sent.lat).not.toBe(12.9);
    expect(sent).toMatchObject({ accuracy: 500, heading: null, speed: null });
  });

  it("ends a timed share on the server and sends nothing more", async () => {
    const t = setup([share("a", { until: 1_000 }), share("b")]);
    t.setTime(1_000);
    await t.engine.handle([fixAt(1_000)]);
    expect(t.stopOnServer).toHaveBeenCalledExactlyOnceWith("a");
    expect(t.send.mock.calls.map(([room]) => room)).toEqual(["b"]);
    expect(t.shares().map((s) => s.roomId)).toEqual(["b"]);
  });

  it("retries ending a timed share when offline, without sending positions", async () => {
    const t = setup([share("a", { until: 1_000 })], { stop: () => Promise.reject(new Error("network")) });
    t.setTime(2_000);
    await t.engine.handle([fixAt(2_000)]);
    await t.engine.handle([fixAt(7_000)]);
    expect(t.stopOnServer).toHaveBeenCalledTimes(2);
    expect(t.send).not.toHaveBeenCalled();
    expect(t.shares()).toHaveLength(1);
  });

  it("retries a failed send on the next fix", async () => {
    const send = vi.fn().mockRejectedValueOnce(new Error("network")).mockResolvedValue(true);
    const t = setup([share("a")], { send });
    await t.engine.handle([fixAt(0)]);
    await t.engine.handle([fixAt(1_000)]);
    expect(send).toHaveBeenCalledTimes(2);
    expect(t.onFailed).toHaveBeenCalledWith("network");
    expect(t.shares()).toHaveLength(1);
  });

  it("tries again on the next fix when the server ignored one as too soon", async () => {
    const send = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
    const t = setup([share("a")], { send });
    for (const at of [0, 1_000, 2_000]) await t.engine.handle([fixAt(at)]);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("replaces the exact position right after switching to approximate, even mid-send", async () => {
    let finish = (_: boolean) => {};
    const send = vi.fn().mockImplementationOnce(() => new Promise<boolean>((resolve) => (finish = resolve)));
    send.mockResolvedValue(true);
    const t = setup([share("a")], { send });
    const sending = t.engine.handle([fixAt(0)]);
    t.setShares([share("a", { approximate: true })]);
    t.engine.forget("a");
    finish(true);
    await sending;
    await t.engine.handle([fixAt(1_000)]);
    expect(send.mock.calls[1][1]).toMatchObject({ accuracy: 500 });
  });

  it("ends a timed share without a GPS fix", async () => {
    const t = setup([share("a", { until: 1_000 }), share("b", { until: 9_000 })]);
    t.setTime(1_000);
    await t.engine.endExpired();
    expect(t.shares().map((s) => s.roomId)).toEqual(["b"]);
    expect(t.send).not.toHaveBeenCalled();
  });

  it("gives up on a room where sharing was turned off elsewhere", async () => {
    const t = setup([share("a")], { send: () => Promise.reject({ message: "not_sharing" }) });
    await t.engine.handle([fixAt(0)]);
    expect(t.shares()).toEqual([]);
  });
});
