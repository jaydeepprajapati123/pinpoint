import { describe, expect, it } from "vitest";
import type { MemberLocation } from "./locations";
import { activeSos, locationWithSos, sosRowSchema } from "./sos";

const sos = { at: 5_000, startedAt: 1_000, lat: 15.5, lng: 73.8, accuracy: 12 };

describe("sosRowSchema", () => {
  it("reads a row", () => {
    const row = {
      user_id: "a",
      lat: 15.5,
      lng: 73.8,
      accuracy_m: 12,
      started_at: "1970-01-01T00:00:01Z",
      updated_at: "1970-01-01T00:00:05Z",
    };
    expect(sosRowSchema.parse(row)).toEqual({ userId: "a", sos });
  });
});

describe("activeSos", () => {
  it("adds those from older websites, which only publish them", () => {
    expect(activeSos({ a: sos }, { b: { sos } })).toEqual({ a: sos, b: sos });
  });

  it("lets the database say when a stored one has ended", () => {
    const published = { a: { sos: { ...sos, stored: true } } };
    expect(activeSos({}, published)).toEqual({});
    expect(activeSos(null, published)).toEqual({ a: published.a.sos });
  });
});

describe("locationWithSos", () => {
  const at = (updatedAt: number): MemberLocation => ({
    userId: "a", lat: 1, lng: 2, accuracy: 5, heading: 90, speed: 3, updatedAt,
  });

  it("uses the newest of the two", () => {
    expect(locationWithSos("a", at(6_000), sos)).toEqual(at(6_000));
    expect(locationWithSos("a", at(4_000), sos)).toMatchObject({ userId: "a", lat: 15.5, speed: null, updatedAt: 5_000 });
  });

  it("shows someone who isn't sharing, but only during an SOS", () => {
    expect(locationWithSos("a", undefined, sos)?.lng).toBe(73.8);
    expect(locationWithSos("a", undefined, undefined)).toBeUndefined();
  });
});
