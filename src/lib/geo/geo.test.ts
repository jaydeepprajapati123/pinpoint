import { describe, expect, it } from "vitest";
import { circleRing, destination, distanceMeters } from "./distance";
import { formatAccuracy, formatAgo, freshness } from "./freshness";
import { SEND_POLICY, shouldSend, toFix, type Fix } from "./throttle";

const goa = { lat: 15.4909, lng: 73.8278 };

describe("distanceMeters", () => {
  it("is zero for the same point", () => {
    expect(distanceMeters(goa, goa)).toBe(0);
  });

  it("matches a known distance (London → Paris ≈ 344 km)", () => {
    const london = { lat: 51.5074, lng: -0.1278 };
    const paris = { lat: 48.8566, lng: 2.3522 };
    expect(distanceMeters(london, paris) / 1000).toBeCloseTo(344, -1);
  });

  it("round-trips with destination()", () => {
    for (const bearing of [0, 45, 90, 180, 270]) {
      expect(distanceMeters(goa, destination(goa, bearing, 250))).toBeCloseTo(250, 3);
    }
  });

  it("wraps longitude across the antimeridian", () => {
    const p = destination({ lat: 0, lng: 179.9995 }, 90, 1000);
    expect(p.lng).toBeLessThan(-179);
  });
});

describe("circleRing", () => {
  it("is closed and every vertex sits on the radius", () => {
    const ring = circleRing(goa, 30, 16);
    expect(ring).toHaveLength(17);
    expect(ring[0]).toEqual(ring[16]);
    for (const [lng, lat] of ring) {
      expect(distanceMeters(goa, { lat, lng })).toBeCloseTo(30, 3);
    }
  });
});

describe("shouldSend", () => {
  const fix = (over: Partial<Fix>): Fix => ({ ...goa, accuracy: 15, heading: null, speed: null, at: 0, ...over });
  const moved = (meters: number) => destination(goa, 90, meters);

  it("always sends the first fix", () => {
    expect(shouldSend(null, fix({}))).toBe(true);
  });

  it("never sends faster than the minimum interval, even when moving", () => {
    expect(shouldSend(fix({}), fix({ ...moved(500), at: SEND_POLICY.minIntervalMs - 1 }))).toBe(false);
  });

  it("sends after moving far enough", () => {
    const at = SEND_POLICY.minIntervalMs;
    expect(shouldSend(fix({}), fix({ ...moved(SEND_POLICY.minMoveM + 1), at }))).toBe(true);
    expect(shouldSend(fix({}), fix({ ...moved(SEND_POLICY.minMoveM - 2), at }))).toBe(false);
  });

  it("sends when accuracy improves a lot", () => {
    const at = SEND_POLICY.minIntervalMs;
    expect(shouldSend(fix({ accuracy: 80 }), fix({ accuracy: 10, at }))).toBe(true);
    expect(shouldSend(fix({ accuracy: 20 }), fix({ accuracy: 10, at }))).toBe(false);
  });

  it("heartbeats while standing still", () => {
    expect(shouldSend(fix({}), fix({ at: SEND_POLICY.heartbeatMs }))).toBe(true);
  });
});

describe("toFix", () => {
  const position = (coords: Partial<GeolocationCoordinates>): GeolocationPosition =>
    ({
      timestamp: 1234,
      coords: { latitude: 1, longitude: 2, accuracy: 5, heading: null, speed: null, altitude: null, altitudeAccuracy: null, ...coords },
    }) as GeolocationPosition;

  it("drops NaN heading and normalizes into [0, 360)", () => {
    expect(toFix(position({ heading: NaN })).heading).toBeNull();
    expect(toFix(position({ heading: 360 })).heading).toBe(0);
    expect(toFix(position({ heading: -90 })).heading).toBe(270);
  });

  it("keeps the browser timestamp", () => {
    expect(toFix(position({})).at).toBe(1234);
  });
});

describe("freshness / formatting", () => {
  it("classifies ages", () => {
    expect(freshness(0, 10_000)).toBe("live");
    expect(freshness(0, 60_000)).toBe("recent");
    expect(freshness(0, 10 * 60_000)).toBe("stale");
  });

  it("formats ages", () => {
    expect(formatAgo(0, 3_000)).toBe("just now");
    expect(formatAgo(5_000, 0)).toBe("just now");
    expect(formatAgo(0, 42_000)).toBe("42 s ago");
    expect(formatAgo(0, 3 * 60_000)).toBe("3 min ago");
    expect(formatAgo(0, 2 * 3_600_000)).toBe("2 h ago");
    expect(formatAgo(0, 50 * 3_600_000)).toBe("2 d ago");
  });

  it("formats accuracy", () => {
    expect(formatAccuracy(12.4)).toBe("±12 m");
    expect(formatAccuracy(1500)).toBe("±1.5 km");
  });
});
