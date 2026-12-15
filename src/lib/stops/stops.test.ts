import { describe, expect, it } from "vitest";
import { distanceMeters } from "@pinpoint/core/geo/distance";
import { buildOverpassQuery, toPlace } from "@/lib/places/overpass";
import type { Place, PlacesProvider } from "@pinpoint/core/places/types";
import type { Route, RoutingProvider } from "@pinpoint/core/routing/types";
import { findStops, searchWindowM } from "./find";
import { corridor, cumulativeDistances, legAt, pointAlong, targetDistance } from "./geometry";
import { preselect, rankStops } from "./rank";

// A straight east-west line along the equator: 0.01° of longitude ≈ 1113 m.
const line: [number, number][] = [
  [0, 0],
  [0.01, 0],
  [0.02, 0],
  [0.04, 0],
];
const cum = cumulativeDistances(line);

const place = (id: string, lng: number, extra: Partial<Place> = {}): Place => ({
  id,
  name: id,
  lat: 0.001,
  lng,
  address: null,
  openingHours: null,
  detail: null,
  website: null,
  ...extra,
});

describe("route geometry", () => {
  it("accumulates distances", () => {
    expect(cum[0]).toBe(0);
    expect(cum[3] / 1000).toBeCloseTo(4.45, 1);
  });

  it("finds points along the line, clamped to its ends", () => {
    const half = pointAlong(line, cum, cum[3] / 2);
    expect(half.lng).toBeCloseTo(0.02, 5);
    expect(pointAlong(line, cum, -50)).toEqual({ lat: 0, lng: 0 });
    expect(pointAlong(line, cum, 1e9).lng).toBeCloseTo(0.04, 6);
  });

  it("resamples a stretch of the line", () => {
    const strip = corridor(line, cum, 1000, 3000, 5);
    expect(strip).toHaveLength(5);
    expect(distanceMeters({ lat: 0, lng: 0 }, strip[0])).toBeCloseTo(1000, -1);
    expect(distanceMeters({ lat: 0, lng: 0 }, strip[4])).toBeCloseTo(3000, -1);
  });

  it("maps targets to distances and legs", () => {
    expect(targetDistance("halfway", 10_000, 600)).toBe(5000);
    expect(targetDistance(150, 10_000, 600)).toBe(2500);
    expect(targetDistance(9999, 10_000, 600)).toBe(10_000);
    expect(legAt([1000, 2000, 3000], 500)).toBe(0);
    expect(legAt([1000, 2000, 3000], 2500)).toBe(1);
    expect(legAt([1000, 2000, 3000], 99999)).toBe(2);
  });

  it("sizes the search window by route length and mode", () => {
    expect(searchWindowM(5_000, "car")).toBe(1500);
    expect(searchWindowM(50_000, "car")).toBe(5000);
    expect(searchWindowM(500_000, "car")).toBe(15_000);
    expect(searchWindowM(2_000, "walk")).toBe(500);
  });
});

describe("Overpass", () => {
  it("builds a query with every filter for the category", () => {
    const q = buildOverpassQuery("atm", [{ lat: 1.234567, lng: 2.345678 }], 500, 50);
    expect(q).toContain('nwr["amenity"="atm"](around:500,1.23457,2.34568);');
    expect(q).toContain('nwr["amenity"="bank"]["atm"="yes"](around:500,1.23457,2.34568);');
    expect(q).toContain("out center tags 50;");
  });

  it("normalizes elements and skips unnamed ones where names matter", () => {
    const cafe = toPlace(
      {
        type: "way",
        id: 7,
        center: { lat: 1, lon: 2 },
        tags: {
          name: "Bean",
          cuisine: "coffee_shop;cake",
          "addr:street": "MG Rd",
          "addr:housenumber": "12",
          opening_hours: "08:00-20:00",
        },
      },
      "coffee",
    );
    expect(cafe).toMatchObject({
      id: "osm:way/7",
      name: "Bean",
      lat: 1,
      lng: 2,
      detail: "coffee shop, cake",
      address: "12 MG Rd",
      openingHours: "08:00-20:00",
    });
    expect(toPlace({ type: "node", id: 1, lat: 1, lon: 2, tags: {} }, "coffee")).toBeNull();
    expect(toPlace({ type: "node", id: 1, lat: 1, lon: 2, tags: {} }, "restroom")?.name).toBe(
      "Public toilet",
    );
    expect(toPlace({ type: "node", id: 1, tags: { name: "x" } }, "food")).toBeNull();
  });
});

describe("ranking", () => {
  const target = { lat: 0, lng: 0.02 };

  it("preselects the nearest places and drops near-duplicates", () => {
    const picked = preselect(
      [place("far", 0.039), place("near", 0.021), place("near", 0.0211), place("mid", 0.025)],
      target,
      2,
    );
    expect(picked.map((p) => p.name)).toEqual(["near", "mid"]);
  });

  it("ranks by detour, distance and opening hours, skipping unreachable places", () => {
    const candidates = preselect(
      [
        place("quick", 0.021),
        place("slow", 0.0205),
        place("hours", 0.022, { openingHours: "24/7" }),
        place("unreachable", 0.02),
      ],
      target,
      10,
    );
    const detours = candidates.map(
      (c) => ({ quick: 60, slow: 600, hours: 100, unreachable: null })[c.name as "quick"],
    );
    const ranked = rankStops(candidates, detours, 2000, 3);
    expect(ranked.map((r) => r.name)).toEqual(["hours", "quick", "slow"]);
    expect(ranked[0].detourS).toBe(100);
  });
});

describe("findStops", () => {
  const route: Route = {
    distanceM: cum[3],
    durationS: 400,
    coordinates: line,
    steps: [],
    legs: [{ distanceM: cum[3], durationS: 400 }],
    provider: "fake",
  };

  it("searches around the target and ranks by real detour", async () => {
    let searchedRadius = 0;
    const places: PlacesProvider = {
      name: "Fake places",
      async search(query) {
        searchedRadius = query.radiusM;
        return [place("A", 0.021), place("B", 0.019), place("C", 0.03)];
      },
    };
    const routing: RoutingProvider = {
      name: "fake",
      route: async () => route,
      // points: [legStart, legEnd, ...candidates]; detour = row0[i] + col0[i] - direct (400)
      async matrix(points, sources, destinations) {
        const extra: Record<string, number> = { A: 30, B: 300, C: 10 };
        return sources.map((s) =>
          destinations.map((d) => {
            if (s === 0 && d === 1) return 400;
            const name = (points[s === 0 ? d : s] as Place).name;
            return (s === 0 ? 200 : 200) + extra[name] / 2;
          }),
        );
      },
    };
    const result = await findStops(
      {
        from: { lat: 0, lng: 0 },
        to: { lat: 0, lng: 0.04 },
        via: [],
        mode: "car",
        category: "food",
        at: "halfway",
      },
      route,
      { routing, places },
      new AbortController().signal,
    );
    expect(searchedRadius).toBe(1000);
    expect(result.target.lng).toBeCloseTo(0.02, 5);
    expect(result.source).toBe("Fake places");
    expect(result.suggestions.map((s) => [s.name, Math.round(s.detourS)])).toEqual([
      ["A", 30],
      ["C", 10],
      ["B", 300],
    ]);
  });

  it("returns no suggestions when nothing is nearby", async () => {
    const result = await findStops(
      { from: { lat: 0, lng: 0 }, to: { lat: 0, lng: 0.04 }, via: [], mode: "walk", category: "atm", at: 60 },
      route,
      {
        routing: { name: "fake", route: async () => route, matrix: async () => [] },
        places: { name: "Empty", search: async () => [] },
      },
      new AbortController().signal,
    );
    expect(result.suggestions).toEqual([]);
  });
});

describe("Nominatim and fallback", async () => {
  const { nominatimPlaces, searchBox } = await import("@/lib/places/nominatim");
  const { createFallbackPlacesProvider } = await import("@/lib/places/fallback");
  const { distanceToLineM } = await import("./geometry");
  const query = { category: "coffee" as const, line: [{ lat: 0, lng: 0 }, { lat: 0, lng: 0.02 }], radiusM: 500, limit: 40 };
  const result = (over: Record<string, unknown>) => ({
    osm_type: "node",
    osm_id: 1,
    lat: "0.001",
    lon: "0.01",
    name: "Bean",
    category: "amenity",
    type: "cafe",
    ...over,
  });

  it("measures distance to a line", () => {
    expect(distanceToLineM({ lat: 0.001, lng: 0.01 }, query.line)).toBeCloseTo(111, -1);
    expect(distanceToLineM({ lat: 0, lng: 0.03 }, query.line)).toBeCloseTo(1113, -1);
  });

  it("grows the search box by the margin", () => {
    const [minLng, minLat, maxLng, maxLat] = searchBox(query.line, 1113);
    expect(minLng).toBeCloseTo(-0.01, 3);
    expect(maxLng).toBeCloseTo(0.03, 3);
    expect(minLat).toBeCloseTo(-0.01, 3);
    expect(maxLat).toBeCloseTo(0.01, 3);
  });

  it("keeps only matching types near the route", () => {
    const places = nominatimPlaces(
      [
        result({ osm_id: 1 }),
        result({ osm_id: 2, category: "building", type: "retail", name: "Cafe" }),
        result({ osm_id: 3, lat: "0.02" }),
        result({ osm_id: 4, name: undefined }),
      ] as never,
      query,
    );
    expect(places.map((p) => p.id)).toEqual(["osm:node/1"]);
  });

  it("falls back to the next provider and keeps the best partial answer", async () => {
    const signal = new AbortController().signal;
    const one = [nominatimPlaces([result({})] as never, query)[0]];
    const failing = { name: "down", search: async () => Promise.reject(new Error("504")) };
    const sparse = { name: "sparse", search: async () => one };
    const empty = { name: "empty", search: async () => [] };
    expect(await createFallbackPlacesProvider([failing, sparse, empty]).search(query, signal)).toEqual(one);
    await expect(createFallbackPlacesProvider([failing]).search(query, signal)).rejects.toThrow("504");
  });
});
