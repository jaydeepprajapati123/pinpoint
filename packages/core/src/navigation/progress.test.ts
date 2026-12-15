import { describe, expect, it } from "vitest";
import { destination } from "@pinpoint/core/geo/distance";
import type { Route } from "@pinpoint/core/routing/types";
import {
  formatStepDistance,
  offRouteThreshold,
  prepareRoute,
  progressAt,
  remainingLine,
  snapToRoute,
  spokenInstruction,
} from "./progress";

// An L-shaped route: 1 km north, then 500 m east.
const start = { lat: 52.5, lng: 13.4 };
const corner = destination(start, 0, 1000);
const end = destination(corner, 90, 500);

const route: Route = {
  distanceM: 1500,
  durationS: 300,
  coordinates: [
    [start.lng, start.lat],
    [corner.lng, corner.lat],
    [end.lng, end.lat],
  ],
  steps: [
    { instruction: "Head north on A Street", distanceM: 1000, durationS: 200, maneuver: "depart" },
    { instruction: "Turn right onto B Street", distanceM: 500, durationS: 100, maneuver: "right" },
    { instruction: "Arrive at your destination", distanceM: 0, durationS: 0, maneuver: "arrive" },
  ],
  legs: [{ distanceM: 1500, durationS: 300 }],
  provider: "test",
};

const prepared = prepareRoute(route);

describe("prepareRoute", () => {
  it("measures the line and places steps on it", () => {
    expect(prepared.lengthM).toBeCloseTo(1500, -1);
    expect(prepared.stepStarts[1]).toBeCloseTo(1000, -1);
    expect(prepared.legEnds).toHaveLength(1);
  });
});

describe("snapToRoute", () => {
  it("snaps a point beside the first segment onto it", () => {
    const beside = destination(destination(start, 0, 400), 90, 20);
    const snap = snapToRoute(prepared, beside);
    expect(snap.alongM).toBeCloseTo(400, -1);
    expect(snap.offsetM).toBeCloseTo(20, 0);
    expect(Math.min(snap.bearing, 360 - snap.bearing)).toBeCloseTo(0, 0);
    expect(snap.segment).toBe(0);
  });

  it("reports the bearing of the second segment", () => {
    const snap = snapToRoute(prepared, destination(corner, 90, 250));
    expect(snap.bearing).toBeGreaterThan(85);
    expect(snap.bearing).toBeLessThan(95);
    expect(remainingLine(prepared, snap)).toHaveLength(2);
  });
});

describe("progressAt", () => {
  it("shows the departure right at the start", () => {
    const p = progressAt(prepared, 5);
    expect(p.step.maneuver).toBe("depart");
    expect(p.arrived).toBe(false);
  });

  it("counts down to the next turn", () => {
    const p = progressAt(prepared, 700);
    expect(p.step.instruction).toBe("Turn right onto B Street");
    expect(p.distanceToStepM).toBeCloseTo(300, -1);
    expect(p.remainingM).toBeCloseTo(800, -1);
    expect(p.remainingS).toBeCloseTo(160, -1);
  });

  it("arrives near the end", () => {
    const p = progressAt(prepared, prepared.lengthM - 10);
    expect(p.arrived).toBe(true);
    expect(p.step.maneuver).toBe("arrive");
  });
});

describe("helpers", () => {
  it("widens the off-route threshold for poor accuracy", () => {
    expect(offRouteThreshold(5, "car")).toBe(45);
    expect(offRouteThreshold(60, "car")).toBe(90);
    expect(offRouteThreshold(500, "walk")).toBe(120);
  });

  it("formats banner distances", () => {
    expect(formatStepDistance(4)).toBe("Now");
    expect(formatStepDistance(47)).toBe("45 m");
    expect(formatStepDistance(1234)).toBe("1.2 km");
  });

  it("phrases spoken prompts", () => {
    expect(spokenInstruction(route.steps[1], 300, false)).toBe("In 300 metres, turn right onto B Street");
    expect(spokenInstruction(route.steps[1], 30, true)).toBe("Turn right onto B Street");
  });
});
