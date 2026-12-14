import { Camera, GeoJSONSource, Layer, Map, Marker, type CameraRef } from "@maplibre/maplibre-react-native";
import type { FeatureCollection, Polygon } from "geojson";
import { useEffect, useMemo, useRef, useState } from "react";
import { Text, useColorScheme, View } from "react-native";
import { circleRing } from "@pinpoint/core/geo/distance";
import { freshness, type Freshness } from "@pinpoint/core/geo/freshness";
import { MAP_STYLE_DARK_URL, MAP_STYLE_URL } from "@pinpoint/core/map-style";

export type MapPerson = {
  id: string;
  name: string;
  color: string;
  lat: number;
  lng: number;
  accuracy: number | null;
  updatedAt: number;
};

const RING: Record<Freshness, string> = { live: "bg-live", recent: "bg-stale", stale: "bg-stale" };
/** Accuracy circles bigger than this are more noise than help (same as the web). */
const MAX_ACCURACY_CIRCLE_M = 2_000;

export function RoomMap({ people, now }: { people: MapPerson[]; now: number }) {
  const dark = useColorScheme() === "dark";
  const camera = useRef<CameraRef>(null);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const centered = useRef(false);

  // Go to the first known position once; after that the person is in charge of the camera.
  const first = people[0];
  useEffect(() => {
    if (!loaded || !first || centered.current) return;
    centered.current = true;
    camera.current?.flyTo({ center: [first.lng, first.lat], zoom: 15, duration: 800 });
  }, [loaded, first]);

  const circles = useMemo<FeatureCollection<Polygon>>(
    () => ({
      type: "FeatureCollection",
      features: people
        .filter((p) => p.accuracy !== null && p.accuracy > 0 && p.accuracy <= MAX_ACCURACY_CIRCLE_M)
        .map((p) => ({
          type: "Feature",
          properties: { color: p.color },
          geometry: { type: "Polygon", coordinates: [circleRing(p, p.accuracy!)] },
        })),
    }),
    [people],
  );

  return (
    <View className="flex-1">
      <Map
        style={{ flex: 1 }}
        mapStyle={dark ? MAP_STYLE_DARK_URL : MAP_STYLE_URL}
        onDidFinishLoadingMap={() => {
          setLoaded(true);
          setFailed(false);
        }}
        onDidFailLoadingMap={() => setFailed(true)}
      >
        <Camera ref={camera} initialViewState={{ center: [0, 20], zoom: 1 }} />
        <GeoJSONSource id="accuracy" data={circles}>
          <Layer
            id="accuracy-fill"
            type="fill"
            paint={{ "fill-color": ["get", "color"], "fill-opacity": 0.12 }}
          />
        </GeoJSONSource>
        {people.map((p) => (
          <Marker key={p.id} id={p.id} lngLat={[p.lng, p.lat]}>
            <Bubble name={p.name} color={p.color} freshness={freshness(p.updatedAt, now)} />
          </Marker>
        ))}
      </Map>
      {failed && (
        <View className="absolute inset-x-4 top-4 rounded-2xl bg-card p-3">
          <Text className="text-sm text-foreground">The map couldn&apos;t load. Check your connection.</Text>
        </View>
      )}
    </View>
  );
}

function Bubble({ name, color, freshness: state }: { name: string; color: string; freshness: Freshness }) {
  return (
    <View
      accessibilityLabel={name}
      className={`size-[52px] items-center justify-center rounded-full ${RING[state]} ${state === "stale" ? "opacity-60" : ""}`}
    >
      <View
        className="size-[46px] items-center justify-center rounded-full border-[3px] border-white"
        style={{ backgroundColor: color }}
      >
        <Text className="text-[15px] font-bold text-white">{name.trim().slice(0, 2).toUpperCase()}</Text>
      </View>
    </View>
  );
}
