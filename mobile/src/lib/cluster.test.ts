import { destination } from "@pinpoint/core/geo/distance";
import { describe, expect, it } from "vitest";
import { groupNearby } from "./cluster";

const goa = { lat: 15.4989, lng: 73.8278 };
const at = (id: string, metres: number) => ({ id, ...destination(goa, 90, metres) });
const ids = (groups: { id: string }[][]) => groups.map((g) => g.map((p) => p.id).join(""));
const none = () => false;

describe("groupNearby", () => {
  // At zoom 15 in Goa, one screen unit is about 2.3 m, so 44 units is about 101 m.
  const people = [at("a", 0), at("b", 90), at("c", 300)];

  it("merges people whose markers overlap", () => {
    expect(ids(groupNearby(people, 15, (p) => p, none))).toEqual(["ab", "c"]);
  });
  it("splits them when zoomed in, and merges more when zoomed out", () => {
    expect(ids(groupNearby(people, 16, (p) => p, none))).toEqual(["a", "b", "c"]);
    expect(ids(groupNearby(people, 13, (p) => p, none))).toEqual(["abc"]);
  });
  it("never groups someone who stands alone, or anyone when fully zoomed in", () => {
    expect(ids(groupNearby(people, 13, (p) => p, (p) => p.id === "b"))).toEqual(["ac", "b"]);
    expect(ids(groupNearby([at("a", 0), at("b", 1)], 18, (p) => p, none))).toEqual(["a", "b"]);
  });
});
