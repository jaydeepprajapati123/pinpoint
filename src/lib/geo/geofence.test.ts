import { describe, expect, it } from "vitest";
import { destination } from "./distance";
import { ARRIVE_WITHIN_M, LEAVE_BEYOND_M, updateFences, type FencePerson, type FenceState } from "./geofence";

const pin = { id: "cafe", lat: 19.076, lng: 72.8777 };
const at = (m: number, accuracy: number | null = 10): FencePerson => ({
  userId: "u1",
  accuracy,
  ...destination(pin, 90, m),
});

/** Feeds positions in order and collects every event. */
function run(distances: (number | FencePerson)[], start: FenceState = {}) {
  let state = start;
  const events: string[] = [];
  for (const d of distances) {
    const r = updateFences(state, [typeof d === "number" ? at(d) : d], [pin]);
    state = r.next;
    events.push(...r.events.map((e) => e.kind));
  }
  return { state, events };
}

describe("updateFences", () => {
  it("records the first position silently, even when already at the pin", () => {
    expect(run([10]).events).toEqual([]);
    expect(run([10]).state).toEqual({ "u1:cafe": true });
    expect(run([5000]).events).toEqual([]);
  });

  it("announces arriving and leaving", () => {
    expect(run([2000, 500, ARRIVE_WITHIN_M - 10, 100, LEAVE_BEYOND_M + 20]).events).toEqual(["arrived", "left"]);
  });

  it("doesn't flap between the two radii", () => {
    expect(run([20, 100, 40, 120, 30, 140]).events).toEqual([]);
    expect(run([1000, 100, 80, 70]).events).toEqual([]);
  });

  it("ignores vague fixes but remembers the previous state", () => {
    const { state, events } = run([1000, at(10, 500)]);
    expect(events).toEqual([]);
    expect(state).toEqual({ "u1:cafe": false });
    expect(run([1000, at(10, 500), 10]).events).toEqual(["arrived"]);
  });

  it("forgets pairs whose person or pin went away", () => {
    const { state } = run([10]);
    expect(updateFences(state, [], [pin]).next).toEqual({});
    expect(updateFences(state, [at(10)], []).next).toEqual({});
  });
});
