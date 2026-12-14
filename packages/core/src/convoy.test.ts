import { describe, expect, it } from "vitest";
import { BEHIND_AFTER_S, convoyLag, stragglers } from "./convoy";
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
