import { describe, expect, it } from "vitest";
import type { EtaShare } from "./eta";
import { isLowBattery, parsePresence, roundBattery, shiftTimes } from "./presence";

const eta: EtaShare = { pinId: "p1", arriveAt: 1_000_000, remainingM: 2000, mode: "car", sentAt: 400_000 };
const sos = { at: 5, lat: 15.5, lng: 73.8, accuracy: 12 };

describe("parsePresence", () => {
  it("reads valid extras, drops invalid ones, and keeps the newest per user", () => {
    const newer = { ...eta, pinId: "p2", sentAt: eta.sentAt + 1 };
    const result = parsePresence({
      a: [{ online_at: "x", eta }, { online_at: "y", eta: newer, approximate: true }],
      b: [{ online_at: "x" }],
      c: [{ eta: { pinId: "p1", arriveAt: "soon" }, battery: { level: 0.4, charging: false } }],
      d: [null],
      e: [{ sos }, { sos: { ...sos, at: 9 } }],
    });
    expect(result).toEqual({
      a: { eta: newer, approximate: true },
      c: { battery: { level: 0.4, charging: false } },
      e: { sos: { ...sos, at: 9 } },
    });
  });

  it("rejects out-of-range values", () => {
    expect(parsePresence({ a: [{ battery: { level: 3, charging: false }, sos: { ...sos, lat: 200 } }] })).toEqual({});
  });
});

describe("battery", () => {
  it("rounds to 5 % and warns at 20 %, unless it's charging", () => {
    expect(roundBattery(0.22)).toBe(0.2);
    expect(isLowBattery({ level: roundBattery(0.22), charging: false })).toBe(true);
    expect(isLowBattery({ level: 0.1, charging: true })).toBe(false);
    expect(isLowBattery({ level: 0.25, charging: false })).toBe(false);
  });
});

describe("shiftTimes", () => {
  it("moves the ETA and SOS times and nothing else", () => {
    const convoy = { pinId: "p1", mode: "car", startedAt: 7 } as const;
    const extras = { eta, sos: { ...sos, startedAt: 3 }, convoy, approximate: true };
    expect(shiftTimes(extras, 1_000)).toEqual({
      eta: { ...eta, arriveAt: eta.arriveAt + 1_000, sentAt: eta.sentAt + 1_000 },
      sos: { ...sos, at: sos.at + 1_000, startedAt: 1_003 },
      convoy,
      approximate: true,
    });
    expect(shiftTimes(shiftTimes(extras, 1_000), -1_000)).toEqual(extras);
  });

  it("keeps undefined, which withdraws an item", () => {
    expect("eta" in shiftTimes({ eta: undefined }, 1_000)).toBe(true);
  });
});
