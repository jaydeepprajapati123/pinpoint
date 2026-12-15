import { describe, expect, it } from "vitest";
import { approximateFix, APPROX_CELL_M } from "./approximate";
import { destination, distanceMeters } from "./distance";

const base = { lat: 15.4989, lng: 73.8278, accuracy: 8, heading: 90, speed: 3, at: 1 };

describe("approximateFix", () => {
  it("lands within half a cell diagonal of the real spot and hides detail", () => {
    const a = approximateFix(base);
    expect(distanceMeters(a, base)).toBeLessThanOrEqual((APPROX_CELL_M / 2) * Math.SQRT2 + 1);
    expect(a).toMatchObject({ accuracy: APPROX_CELL_M, heading: null, speed: null, at: 1 });
  });

  it("gives the same point anywhere in the same cell, so updates can't be averaged", () => {
    const a = approximateFix(base);
    const nearby = approximateFix({ ...base, ...destination(a, 45, 50) });
    expect(nearby.lat).toBeCloseTo(a.lat, 10);
    expect(nearby.lng).toBeCloseTo(a.lng, 10);
  });

  it("moves to another cell after a real move", () => {
    const a = approximateFix(base);
    const far = approximateFix({ ...base, ...destination(base, 0, 1200) });
    expect(distanceMeters(a, far)).toBeGreaterThan(APPROX_CELL_M);
  });

  it("stays valid near the poles and the date line", () => {
    const p = approximateFix({ ...base, lat: 89.999, lng: 179.999 });
    expect(p.lat).toBeLessThanOrEqual(90);
    expect(p.lng).toBeGreaterThanOrEqual(-180);
    expect(p.lng).toBeLessThan(180);
  });
});
