import { expect, it } from "vitest";
import { fixFromPhone } from "./fix";

it("treats iOS's -1 heading, speed and accuracy as unknown", () => {
  const fix = fixFromPhone({
    coords: { latitude: 1, longitude: 2, altitude: 0, altitudeAccuracy: 0, accuracy: -1, heading: -1, speed: -1 },
    timestamp: 5,
  });
  expect(fix).toEqual({ lat: 1, lng: 2, accuracy: null, heading: null, speed: null, at: 5 });
});
