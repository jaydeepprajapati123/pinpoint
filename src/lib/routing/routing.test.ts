import { describe, expect, it } from "vitest";
import { formatDistance, formatDuration } from "@pinpoint/core/directions";
import { RateLimiter, TtlCache } from "@/lib/server/memory";
import { osrmInstruction, osrmManeuver } from "./osrm";

const step = (maneuver: Parameters<typeof osrmInstruction>[0]["maneuver"], name = "") => ({
  distance: 0,
  duration: 0,
  name,
  maneuver,
});

describe("osrmInstruction", () => {
  it("describes departures with a compass heading", () => {
    expect(osrmInstruction(step({ type: "depart", bearing_after: 92 }, "MG Road"))).toBe(
      "Head east on MG Road",
    );
    expect(osrmInstruction(step({ type: "depart", bearing_after: 350 }))).toBe("Head north");
  });

  it("describes turns", () => {
    expect(osrmInstruction(step({ type: "turn", modifier: "left" }, "Rua de Ourem"))).toBe(
      "Turn left onto Rua de Ourem",
    );
    expect(osrmInstruction(step({ type: "turn", modifier: "slight right" }))).toBe("Bear right");
    expect(osrmInstruction(step({ type: "end of road", modifier: "right" }, "NH66"))).toBe(
      "At the end of the road, turn right onto NH66",
    );
    expect(osrmInstruction(step({ type: "fork", modifier: "slight left" }))).toBe("Keep left at the fork");
  });

  it("describes roundabouts with ordinal exits", () => {
    expect(osrmInstruction(step({ type: "roundabout", exit: 2 }, "Avenida"))).toBe(
      "At the roundabout, take the 2nd exit onto Avenida",
    );
    expect(osrmInstruction(step({ type: "rotary", exit: 11 }))).toBe("At the roundabout, take the 11th exit");
  });

  it("describes continuing and arriving", () => {
    expect(osrmInstruction(step({ type: "new name", modifier: "straight" }, "Beach Rd"))).toBe(
      "Continue onto Beach Rd",
    );
    expect(osrmInstruction(step({ type: "arrive", modifier: "left" }))).toBe(
      "Arrive at your destination on the left",
    );
    expect(osrmInstruction(step({ type: "arrive" }))).toBe("Arrive at your destination");
  });

  it("maps maneuvers to icon keys", () => {
    expect(osrmManeuver({ type: "turn", modifier: "sharp right" })).toBe("sharp-right");
    expect(osrmManeuver({ type: "roundabout", modifier: "right" })).toBe("roundabout");
    expect(osrmManeuver({ type: "continue" })).toBe("straight");
  });
});

describe("formatting", () => {
  it("formats distances", () => {
    expect(formatDistance(843)).toBe("840 m");
    expect(formatDistance(12_380)).toBe("12.4 km");
    expect(formatDistance(250_400)).toBe("250 km");
  });

  it("formats durations", () => {
    expect(formatDuration(20)).toBe("under 1 min");
    expect(formatDuration(12 * 60)).toBe("12 min");
    expect(formatDuration(65 * 60)).toBe("1 h 5 min");
    expect(formatDuration(3 * 3600)).toBe("3 h");
  });
});

describe("server memory helpers", () => {
  it("expires and evicts cache entries", () => {
    let now = 0;
    const cache = new TtlCache<number>(2, 1000, () => now);
    cache.set("a", 1);
    cache.set("b", 2);
    cache.set("c", 3);
    expect(cache.get("a")).toBeUndefined();
    expect(cache.get("c")).toBe(3);
    now = 1500;
    expect(cache.get("c")).toBeUndefined();
  });

  it("limits hits per window", () => {
    let now = 0;
    const limiter = new RateLimiter(2, 1000, () => now);
    expect(limiter.allow("u")).toBe(true);
    expect(limiter.allow("u")).toBe(true);
    expect(limiter.allow("u")).toBe(false);
    expect(limiter.allow("other")).toBe(true);
    now = 1001;
    expect(limiter.allow("u")).toBe(true);
  });
});
