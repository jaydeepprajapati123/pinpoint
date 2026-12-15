import { describe, expect, it } from "vitest";
import { destination, distanceMeters, type LatLng } from "@pinpoint/core/geo/distance";
import { planTrips, type TravelTimes } from "./trips";

const meetup = { lat: 19.07, lng: 72.87 };

/** Travel times at a steady 8 m/s in a straight line. */
const timesFor = (people: LatLng[], to: LatLng = meetup): TravelTimes =>
  people.map((p) => [...people, to].map((q) => distanceMeters(p, q) / 8));

const plan = (people: LatLng[], times = timesFor(people)) => planTrips(people, meetup, times);

describe("planTrips", () => {
  it("joins two people who start near each other, the farther one first", () => {
    const near = destination(meetup, 90, 5000);
    const far = destination(meetup, 90, 5600);
    expect(plan([near, far])).toEqual([[1, 0]]);
  });

  it("keeps people apart when they start far from each other", () => {
    expect(plan([destination(meetup, 90, 5000), destination(meetup, 270, 5000)])).toEqual([[0], [1]]);
  });

  it("keeps neighbours apart when they're already about at the meetup", () => {
    expect(plan([destination(meetup, 90, 300), destination(meetup, 270, 300)])).toEqual([[0], [1]]);
  });

  it("doesn't share when the pick-up is a big detour (e.g. across a river)", () => {
    const people = [destination(meetup, 90, 5000), destination(meetup, 90, 5500)];
    const times = timesFor(people);
    times[0][1] = times[1][0] = 1800;
    expect(plan(people, times)).toEqual([[0], [1]]);
  });

  it("doesn't share when there's no way between them, or to the meetup", () => {
    const people = [destination(meetup, 90, 5000), destination(meetup, 90, 5500)];
    const cutOff = timesFor(people);
    cutOff[0][1] = cutOff[1][0] = null;
    expect(plan(people, cutOff)).toEqual([[0], [1]]);
    const stranded = timesFor(people);
    stranded[1][2] = null;
    expect(plan(people, stranded)).toEqual([[0], [1]]);
  });

  it("takes at most four people per trip and leaves no one out", () => {
    const people = [5000, 5100, 5200, 5300, 5400].map((m) => destination(meetup, 90, m));
    const trips = plan(people);
    expect(Math.max(...trips.map((t) => t.length))).toBeLessThanOrEqual(4);
    expect(trips.flat().sort()).toEqual([0, 1, 2, 3, 4]);
  });

  it("handles two people at the very same spot", () => {
    const home = destination(meetup, 90, 5000);
    expect(plan([home, home])[0]).toHaveLength(2);
  });
});
