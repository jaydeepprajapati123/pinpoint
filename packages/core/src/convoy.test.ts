import { describe, expect, it } from "vitest";
import { BEHIND_AFTER_S, convoyGapAt, convoyLag, convoyText, stragglers } from "./convoy";
import type { EtaShare } from "./eta";

const eta = (pinId: string, arriveAt: number): EtaShare => ({ pinId, arriveAt, remainingM: 1000, mode: "car", sentAt: 0 });

describe("convoy", () => {
  it("measures lag only for members heading to the same pin", () => {
    expect(convoyLag(eta("p", 1_000_000), eta("p", 1_120_000))).toBe(120);
    expect(convoyLag(eta("p", 1_000_000), eta("q", 1_120_000))).toBeNull();
    expect(convoyLag(eta("p", 1_000_000), undefined)).toBeNull();
  });

  it("lists members more than the threshold behind", () => {
    const etas = {
      lead: eta("p", 0),
      close: eta("p", (BEHIND_AFTER_S - 10) * 1000),
      far: eta("p", (BEHIND_AFTER_S + 60) * 1000),
      ahead: eta("p", -60_000),
      other: eta("q", 3_600_000),
    };
    expect(stragglers("lead", etas)).toEqual([{ userId: "far", lagS: BEHIND_AFTER_S + 60 }]);
    expect(stragglers("nobody", etas)).toEqual([]);
  });
});

describe("convoyText", () => {
  const following = (gapM: number | null) => convoyText({ role: "following", otherId: "a", gapM }, "Arjun");
  const leading = (gapM: number | null) => convoyText({ role: "leading", otherId: "a", gapM }, "Arjun");

  it("says where the leader is", () => {
    expect(following(1200)).toBe("Arjun is 1.2 km ahead");
    expect(following(-400)).toBe("Arjun is 400 m behind");
    expect(following(100)).toBe("With Arjun");
    expect(following(null)).toBe("Following Arjun");
  });

  it("tells the leader who is furthest behind", () => {
    expect(leading(-2500)).toBe("Leading · Arjun is 2.5 km behind");
    expect(leading(-100)).toBe("Leading · everyone is with you");
    expect(convoyText({ role: "leading", otherId: null, gapM: null }, null)).toBe("Leading · no one following yet");
  });
});

describe("convoyGapAt", () => {
  it("stays on the scale", () => {
    expect(convoyGapAt(0)).toBeCloseTo(0.12);
    expect(convoyGapAt(-90_000)).toBeCloseTo(0.88);
  });
});
