import { GeoJSONSource, Layer } from "@maplibre/maplibre-react-native";
import type { Feature, FeatureCollection, LineString, Point } from "geojson";
import { useMemo } from "react";
import type { Line } from "@/lib/bounds";

/** Everyone's way to the meetup; people going together share a line. */
export type MapTrips = {
  lines: { coordinates: Line; colors: string[] }[];
  /** Changes with the meetup or the travel mode, not when the trips are only refreshed. */
  frameKey: string;
};

/** Space between the lines of trips on the same road. */
const TRIP_GAP = 7;
const ROUTE = { casing: "#1e40af", line: "#3b82f6", travelled: "#94a3b8" };
const ROUND = { "line-cap": "round", "line-join": "round" } as const;

const collection = <T extends LineString | Point>(features: Feature<T>[]): FeatureCollection<T> => ({
  type: "FeatureCollection",
  features,
});
const line = (coordinates: Line, properties: Feature["properties"]): Feature<LineString> => ({
  type: "Feature",
  properties,
  geometry: { type: "LineString", coordinates },
});

/** Lines on the map: your route, split where you are while navigating, or everyone's way to a meetup. */
export function RouteLayers({
  route,
  travelled,
  ahead,
  trips,
}: {
  /** Your route, before you set off. */
  route: Line | null;
  /** While navigating: behind and ahead of you. */
  travelled: Line | null;
  ahead: Line | null;
  trips: MapTrips | null;
}) {
  const drawn = ahead ?? route;
  const lines = useMemo(
    () =>
      collection([
        ...(travelled && travelled.length > 1 ? [line(travelled, { part: "travelled" })] : []),
        ...(drawn && drawn.length > 1 ? [line(drawn, { part: "ahead" })] : []),
      ]),
    [travelled, drawn],
  );
  const start = useMemo(
    () =>
      collection<Point>(
        route && !ahead
          ? [{ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: route[0] } }]
          : [],
      ),
    [route, ahead],
  );
  const tripLines = useMemo(
    () =>
      collection(
        (trips?.lines ?? []).map(({ coordinates, colors }, i, all) =>
          line(coordinates, {
            color: colors[0],
            // Avatar colours can repeat; a shared trip should still look shared.
            second: colors.length > 1 ? (colors.find((c) => c !== colors[0]) ?? "#ffffff") : "",
            offset: (i - (all.length - 1) / 2) * TRIP_GAP,
          }),
        ),
      ),
    [trips],
  );
  const navigating = ahead !== null;

  return (
    <>
      <GeoJSONSource id="trips" data={tripLines}>
        <Layer
          id="trips-casing"
          type="line"
          layout={ROUND}
          paint={{
            "line-color": "#ffffff",
            "line-width": ["case", ["==", ["get", "second"], ""], 8, 11],
            "line-offset": ["get", "offset"],
          }}
        />
        <Layer
          id="trips-line"
          type="line"
          layout={ROUND}
          paint={{
            "line-color": ["get", "color"],
            "line-width": ["case", ["==", ["get", "second"], ""], 5, 8],
            "line-offset": ["get", "offset"],
          }}
        />
        {/* Travelling together: dashes in another person's colour. */}
        <Layer
          id="trips-together"
          type="line"
          filter={["!=", ["get", "second"], ""]}
          paint={{
            "line-color": ["get", "second"],
            "line-width": 8,
            "line-offset": ["get", "offset"],
            "line-dasharray": [1.5, 1.5],
          }}
        />
      </GeoJSONSource>
      <GeoJSONSource id="route" data={lines}>
        <Layer
          id="route-travelled"
          type="line"
          filter={["==", ["get", "part"], "travelled"]}
          layout={ROUND}
          paint={{ "line-color": ROUTE.travelled, "line-width": 7, "line-opacity": 0.8 }}
        />
        <Layer
          id="route-casing"
          type="line"
          filter={["==", ["get", "part"], "ahead"]}
          layout={ROUND}
          paint={{ "line-color": ROUTE.casing, "line-width": navigating ? 12 : 10 }}
        />
        <Layer
          id="route-line"
          type="line"
          filter={["==", ["get", "part"], "ahead"]}
          layout={ROUND}
          paint={{ "line-color": ROUTE.line, "line-width": navigating ? 8 : 6 }}
        />
      </GeoJSONSource>
      <GeoJSONSource id="route-start" data={start}>
        <Layer
          id="route-start-dot"
          type="circle"
          paint={{
            "circle-radius": 7,
            "circle-color": "#ffffff",
            "circle-stroke-color": ROUTE.casing,
            "circle-stroke-width": 4,
          }}
        />
      </GeoJSONSource>
    </>
  );
}
