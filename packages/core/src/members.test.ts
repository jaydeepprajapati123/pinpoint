import { describe, expect, it } from "vitest";
import { initials, whereText } from "./members";

describe("initials", () => {
  it("uses first and last name, or the first two letters", () => {
    expect(initials("Priya Anand Rao")).toBe("PR");
    expect(initials(" sam ")).toBe("SA");
    expect(initials("  ")).toBe("?");
  });
});

describe("whereText", () => {
  const location = { userId: "a", lat: 15.5, lng: 73.8, accuracy: 10, heading: null, speed: null, updatedAt: 0 };
  const base = { isMe: false, sharing: true, location, myPosition: null, places: [], approx: false };
  const cafe = { title: "Café", lat: 15.5005, lng: 73.8 };

  it("explains why there's no position", () => {
    expect(whereText({ ...base, sharing: false })).toBe("Not sharing location");
    expect(whereText({ ...base, location: undefined })).toBe("Finding location…");
  });
  it("names a nearby pin, but not for an approximate position", () => {
    expect(whereText({ ...base, places: [cafe] })).toBe("At Café");
    expect(whereText({ ...base, places: [cafe], approx: true })).toBe("On the map · approximate");
  });
  it("gives the distance from you", () => {
    expect(whereText({ ...base, myPosition: { lat: 15.52, lng: 73.8 } })).toMatch(/km away$/);
  });
});
