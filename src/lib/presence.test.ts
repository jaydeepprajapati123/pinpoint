import { describe, expect, it } from "vitest";
import type { EtaShare } from "./eta";
import { parsePresence } from "./presence";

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
