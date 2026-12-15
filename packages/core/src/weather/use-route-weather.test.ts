import { describe, expect, it } from "vitest";
import { weatherTime, wetWarning } from "./use-route-weather";

const at = Date.UTC(2026, 0, 1, 12);
const dry = { at, tempC: 28, precipProb: 10, code: 1 };

describe("wetWarning", () => {
  it("says nothing when it stays dry", () => {
    expect(wetWarning([dry])).toBeNull();
  });

  it("names the first wet weather you'd meet", () => {
    const storm = { ...dry, at: at + 3600_000, code: 95 };
    expect(wetWarning([dry, storm])).toBe(`Thunderstorm likely around ${weatherTime(storm.at)}.`);
  });

  it("says rain when only the chance of rain is high", () => {
    expect(wetWarning([{ ...dry, precipProb: 80 }])).toBe(`Rain likely around ${weatherTime(at)}.`);
  });
});
