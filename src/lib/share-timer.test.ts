import { describe, expect, it } from "vitest";
import { formatTimeLeft, shareTimerExpired } from "./share-timer";

describe("share timer", () => {
  it("expires only timed shares, at the deadline", () => {
    expect(shareTimerExpired(null, 5)).toBe(false);
    expect(shareTimerExpired({ kind: "arrive" }, 5)).toBe(false);
    expect(shareTimerExpired({ kind: "for", until: 10, label: "1 h" }, 9)).toBe(false);
    expect(shareTimerExpired({ kind: "for", until: 10, label: "1 h" }, 10)).toBe(true);
  });

  it("formats the time left, rounding up", () => {
    expect(formatTimeLeft(30_000, 0)).toBe("1 min");
    expect(formatTimeLeft(42 * 60_000, 0)).toBe("42 min");
    expect(formatTimeLeft(60 * 60_000, 0)).toBe("1 h");
    expect(formatTimeLeft(185 * 60_000, 0)).toBe("3 h 5 min");
  });
});
