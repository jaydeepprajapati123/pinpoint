import { describe, expect, it } from "vitest";
import { howFarText, togetherText } from "./text";

const nameOf = (id: string) => ({ a: "Alice", b: "Bob" })[id] ?? "?";

describe("howFarText", () => {
  const place = { lat: 0, lng: 0 };
  const alice = { userId: "a", lat: 0, lng: 0.01 };
  const bob = { userId: "b", lat: 0, lng: 0.02 };

  it("says how far you and the farthest person are", () => {
    expect(howFarText(place, [alice, bob], "a", nameOf)).toBe("1.1 km from you · farthest: Bob, 2.2 km");
    expect(howFarText(place, [alice, bob], "b", nameOf)).toBe("2.2 km from you");
    expect(howFarText(place, [], "a", nameOf)).toBeNull();
  });
});

describe("togetherText", () => {
  const trip = {
    userIds: ["a", "b"],
    distanceM: 5000,
    durationS: 600,
    coordinates: [],
    legs: [
      { distanceM: 900, durationS: 180 },
      { distanceM: 4100, durationS: 420 },
    ],
  };

  it("is written for whoever reads it", () => {
    expect(togetherText(trip, "a", nameOf)).toBe("You set off first and meet Bob after 3 min.");
    expect(togetherText(trip, "b", nameOf)).toBe("Alice sets off first and meets you after 3 min.");
  });
});
