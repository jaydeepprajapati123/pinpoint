import { describe, expect, it } from "vitest";
import { ETA_MAX_AGE_MS, etasFromPresence, freshEtas, secondsLeft, shouldResendEta, type EtaShare } from "./eta";

const base: EtaShare = { pinId: "p1", arriveAt: 1_000_000, remainingM: 2000, mode: "car", sentAt: 400_000 };

describe("shouldResendEta", () => {
  it("sends the first estimate and the withdrawal", () => {
    expect(shouldResendEta(null, base)).toBe(true);
    expect(shouldResendEta(base, null)).toBe(true);
    expect(shouldResendEta(null, null)).toBe(false);
  });

  it("skips small changes until a minute has passed", () => {
    const small = { ...base, arriveAt: base.arriveAt + 10_000, sentAt: base.sentAt + 5_000 };
    expect(shouldResendEta(base, small)).toBe(false);
    expect(shouldResendEta(base, { ...small, sentAt: base.sentAt + 60_000 })).toBe(true);
  });

  it("sends when the arrival time shifts, or the target or mode changes", () => {
    expect(shouldResendEta(base, { ...base, arriveAt: base.arriveAt + 30_000 })).toBe(true);
    expect(shouldResendEta(base, { ...base, arriveAt: base.arriveAt - 45_000 })).toBe(true);
    expect(shouldResendEta(base, { ...base, pinId: "p2" })).toBe(true);
    expect(shouldResendEta(base, { ...base, mode: "walk" })).toBe(true);
  });
});

describe("etasFromPresence", () => {
  it("reads valid ETAs, ignores others, and keeps the newest per user", () => {
    const newer = { ...base, pinId: "p2", sentAt: base.sentAt + 1 };
    const result = etasFromPresence({
      a: [{ online_at: "x", eta: base }, { online_at: "y", eta: newer }],
      b: [{ online_at: "x" }],
      c: [{ eta: { pinId: "p1", arriveAt: "soon" } }],
      d: [null],
    });
    expect(result).toEqual({ a: newer });
  });
});

describe("freshEtas / secondsLeft", () => {
  it("drops estimates older than the cut-off", () => {
    const etas = { a: base, b: { ...base, sentAt: base.sentAt - ETA_MAX_AGE_MS - 1 } };
    expect(Object.keys(freshEtas(etas, base.sentAt))).toEqual(["a"]);
  });

  it("never goes negative", () => {
    expect(secondsLeft(base, base.arriveAt - 90_000)).toBe(90);
    expect(secondsLeft(base, base.arriveAt + 5_000)).toBe(0);
  });
});
