import { describe, expect, it } from "vitest";
import { destination, distanceMeters } from "@pinpoint/core/geo/distance";
import type { Place } from "@pinpoint/core/places/types";
import { meetSearchRadius, minimaxCenter, rankMeetingPlaces } from "./meet";

const a = { lat: 19.07, lng: 72.87 };
const b = destination(a, 90, 4000);

const place = (id: string, at: { lat: number; lng: number }): Place => ({
  id,
  name: id,
  ...at,
  address: null,
  openingHours: null,
  detail: null,
  website: null,
});

describe("minimaxCenter", () => {
  it("is the midpoint for two people", () => {
    const { center, radiusM } = minimaxCenter([a, b]);
    expect(Math.abs(distanceMeters(center, a) - 2000)).toBeLessThan(20);
    expect(Math.abs(radiusM - 2000)).toBeLessThan(20);
  });

  it("ignores someone in the middle and is pulled by the outliers", () => {
    const c = destination(a, 90, 1000);
    const { radiusM } = minimaxCenter([a, b, c]);
    expect(Math.abs(radiusM - 2000)).toBeLessThan(20);
  });
});

describe("rankMeetingPlaces", () => {
  it("prefers the place with the shortest longest trip", () => {
    const fair = place("fair", destination(a, 90, 2100));
    const unfair = place("unfair", destination(a, 90, 300));
    const ranked = rankMeetingPlaces([unfair, fair], [a, b]);
    expect(ranked.map((p) => p.id)).toEqual(["fair", "unfair"]);
    expect(ranked[0].distancesM).toHaveLength(2);
    expect(ranked[0].maxM).toBeLessThan(2200);
  });
});

describe("meetSearchRadius", () => {
  it("stays between 800 m and 5 km", () => {
    expect(meetSearchRadius(100)).toBe(800);
    expect(meetSearchRadius(100_000)).toBe(5000);
    expect(meetSearchRadius(4000)).toBe(1400);
  });
});
