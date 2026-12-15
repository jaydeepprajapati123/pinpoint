import { destination } from "@pinpoint/core/geo/distance";
import { describe, expect, it } from "vitest";
import { markerAt } from "./hit-test";

const goa = { lat: 15.4989, lng: 73.8278 };
const view = { zoom: 16, bearing: 0 };
// At zoom 16 in Goa, one screen unit is about 1.15 m.
const tap = (bearing: number, px: number) => destination(goa, bearing, px * 1.15);
const ana = { id: "ana", at: goa, shape: "bubble" as const };
const cafe = { id: "cafe", at: goa, shape: "pin" as const };

describe("markerAt", () => {
  it("tells a person from the pin they're standing at", () => {
    expect(markerAt(tap(0, 10), [ana, cafe], view)?.id).toBe("ana");
    expect(markerAt(tap(0, 38), [ana, cafe], view)?.id).toBe("cafe");
    expect(markerAt(tap(180, 20), [ana, cafe], view)?.id).toBe("ana");
  });
  it("misses when the tap is outside both", () => {
    expect(markerAt(tap(0, 60), [ana, cafe], view)).toBeNull();
    expect(markerAt(tap(90, 35), [ana, cafe], view)).toBeNull();
  });
  it("follows the screen, not north, when the map is turned", () => {
    // With east at the top, the pin's head is to the east.
    expect(markerAt(tap(90, 38), [cafe], { ...view, bearing: 90 })?.id).toBe("cafe");
    expect(markerAt(tap(0, 38), [cafe], { ...view, bearing: 90 })).toBeNull();
  });
});
