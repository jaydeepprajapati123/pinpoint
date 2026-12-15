import { describe, expect, it } from "vitest";
import { centerOf, frameOf, lineBounds, toLine } from "./bounds";

describe("bounds", () => {
  it("finds the box and its middle", () => {
    const line = toLine([
      { lat: 15, lng: 73 },
      { lat: 19, lng: 72 },
      { lat: 17, lng: 74 },
    ]);
    expect(lineBounds(line)).toEqual([72, 15, 74, 19]);
    expect(centerOf(line)).toEqual({ lat: 17, lng: 73 });
  });

  it("never frames less than the given width", () => {
    const [west, south, east, north] = frameOf([[73, 15], [73, 15]], 600);
    expect((north - south) * 111_195).toBeCloseTo(600, 0);
    expect(east - west).toBeGreaterThan(north - south);
    expect(frameOf([[72, 15], [74, 19]], 600)).toEqual([72, 15, 74, 19]);
  });

  it("copes with a very long route", () => {
    const line = Array.from({ length: 300_000 }, (_, i): [number, number] => [i / 10_000, 10]);
    expect(lineBounds(line)).toEqual([0, 10, 29.9999, 10]);
  });
});
