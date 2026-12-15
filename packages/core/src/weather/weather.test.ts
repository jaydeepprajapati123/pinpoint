import { describe, expect, it } from "vitest";
import { destination } from "@pinpoint/core/geo/distance";
import { nearestHour, weatherKind, weatherSamples } from "./weather";

const a = { lat: 15.5, lng: 73.8 };
const b = destination(a, 0, 100_000);
const line: [number, number][] = [
  [a.lng, a.lat],
  [b.lng, b.lat],
];

describe("weatherSamples", () => {
  it("checks just the start of short trips", () => {
    expect(weatherSamples(line, 10 * 60, 1_000)).toEqual([{ lat: a.lat, lng: a.lng, at: 1_000 }]);
  });

  it("checks the start and end of medium trips", () => {
    const s = weatherSamples(line, 20 * 60, 1_000);
    expect(s).toHaveLength(2);
    expect(s[0]).toMatchObject({ lat: a.lat, at: 1_000 });
    expect(s[1].lat).toBeCloseTo(b.lat, 6);
    expect(s[1].at).toBe(1_000 + 20 * 60_000);
  });

  it("adds points in between for longer trips, timed by distance", () => {
    const s = weatherSamples(line, 4 * 3600, 0);
    expect(s).toHaveLength(5);
    expect(s[2].at).toBe(2 * 3600_000);
    expect(s[2].lat).toBeCloseTo((a.lat + b.lat) / 2, 3);
  });
});

describe("nearestHour", () => {
  const hours = ["2026-11-28T10:00", "2026-11-28T11:00", "2026-11-28T12:00"];
  it("picks the closest hour, or none if far off", () => {
    expect(nearestHour(hours, Date.parse("2026-11-28T11:20Z"))).toBe(1);
    expect(nearestHour(hours, Date.parse("2026-11-28T18:00Z"))).toBe(-1);
  });
});

describe("weatherKind", () => {
  it("groups WMO codes", () => {
    expect(weatherKind(0).kind).toBe("clear");
    expect(weatherKind(63).kind).toBe("rain");
    expect(weatherKind(82).label).toBe("Heavy rain");
    expect(weatherKind(95).kind).toBe("storm");
  });
});
