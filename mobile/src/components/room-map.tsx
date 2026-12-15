import {
  Camera,
  GeoJSONSource,
  Layer,
  Map,
  Marker,
  type CameraRef,
  type LngLatBounds,
} from "@maplibre/maplibre-react-native";
import { circleRing, destination, type LatLng } from "@pinpoint/core/geo/distance";
import { formatAccuracy, formatAgo, freshness } from "@pinpoint/core/geo/freshness";
import type { MemberLocation } from "@pinpoint/core/locations";
import { MAP_STYLE_DARK_URL, MAP_STYLE_URL } from "@pinpoint/core/map-style";
import type { FeatureCollection, Polygon } from "geojson";
import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, Text, useColorScheme, View } from "react-native";
import { groupNearby } from "@/lib/cluster";
import { ClusterMarker, MemberMarker } from "./member-marker";
import { TextButton } from "./ui";

export type MapPerson = {
  userId: string;
  name: string;
  color: string;
  isMe: boolean;
  approximate: boolean;
  location: MemberLocation;
};

/** Fly to someone; `nonce` lets the same person be picked twice. */
export type MapFocus = { userId: string; nonce: number } | null;

const CLOSE_ZOOM = 15;
/** Keeps whole markers inside the frame, not just their centres. */
const MARGIN = 56;
/** Framing never zooms in closer than an area this wide (m): the camera has no zoom limit of its own. */
const EVERYONE_MIN_M = 600;
const GROUP_MIN_M = 40;
/** Accuracy circles bigger than this are more noise than help (same as the web). */
const MAX_ACCURACY_CIRCLE_M = 2_000;

function boundsOf(points: LatLng[]): LngLatBounds {
  const lngs = points.map((p) => p.lng);
  const lats = points.map((p) => p.lat);
  return [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)];
}

export function RoomMap({
  people,
  now,
  focus,
  insets,
}: {
  people: MapPerson[];
  now: number;
  focus: MapFocus;
  /** Height covered by the header and the bottom sheet, so the camera works around them. */
  insets: { top: number; bottom: number };
}) {
  const dark = useColorScheme() === "dark";
  const camera = useRef<CameraRef>(null);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [view, setView] = useState({ zoom: 1, bearing: 0 });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = people.find((p) => p.userId === selectedId) ?? null;
  const me = people.find((p) => p.isMe) ?? null;

  const flyTo = ({ lng, lat }: LatLng) =>
    camera.current?.flyTo({
      center: [lng, lat],
      zoom: Math.max(view.zoom, CLOSE_ZOOM),
      padding: { top: insets.top, bottom: insets.bottom, left: 0, right: 0 },
      duration: 800,
    });

  /** Frames these people, in an area at least `minWidth` metres wide. */
  const show = (shown: MapPerson[], minWidth: number) => {
    if (shown.length === 0) return;
    const [west, south, east, north] = boundsOf(shown.map((p) => p.location));
    const center = { lat: (south + north) / 2, lng: (west + east) / 2 };
    const edges = [0, 90, 180, 270].map((bearing) => destination(center, bearing, minWidth / 2));
    camera.current?.fitBounds(boundsOf([...shown.map((p) => p.location), ...edges]), {
      padding: {
        top: insets.top + MARGIN,
        bottom: insets.bottom + MARGIN,
        left: MARGIN,
        right: MARGIN,
      },
      duration: 800,
    });
  };

  // Frame everyone the first time there's someone to show, and again when you join them by sharing.
  // After that the person is in charge of the camera.
  const framed = useRef({ anyone: false, me: false });
  useEffect(() => {
    if (!loaded || people.length === 0) return;
    const isNew = !framed.current.anyone || (me !== null && !framed.current.me);
    framed.current = { anyone: true, me: me !== null };
    if (isNew) show(people, EVERYONE_MIN_M);
  });

  // Fly to someone picked from the list.
  useEffect(() => {
    const target = people.find((p) => p.userId === focus?.userId);
    if (!loaded || !target) return;
    setSelectedId(target.userId);
    flyTo(target.location);
    // Only for a new request, not for every move they make.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, focus]);

  const groups = useMemo(
    () => groupNearby(people, view.zoom, (p) => p.location, (p) => p.isMe || p.userId === selectedId),
    [people, view.zoom, selectedId],
  );

  const circles = useMemo<FeatureCollection<Polygon>>(
    () => ({
      type: "FeatureCollection",
      features: people.flatMap(({ location, color }) =>
        location.accuracy && location.accuracy <= MAX_ACCURACY_CIRCLE_M
          ? [
              {
                type: "Feature",
                properties: { color },
                geometry: { type: "Polygon", coordinates: [circleRing(location, location.accuracy)] },
              },
            ]
          : [],
      ),
    }),
    [people],
  );

  return (
    <View className="flex-1">
      <Map
        style={{ flex: 1 }}
        mapStyle={dark ? MAP_STYLE_DARK_URL : MAP_STYLE_URL}
        logo={false}
        attributionPosition={{ top: insets.top + 8, left: 12 }}
        compassPosition={{ top: insets.top + 8, right: 12 }}
        onDidFinishLoadingMap={() => {
          setLoaded(true);
          setFailed(false);
        }}
        onDidFailLoadingMap={() => setFailed(true)}
        onRegionDidChange={({ nativeEvent: { zoom, bearing } }) => setView({ zoom, bearing })}
        onPress={() => setSelectedId(null)}
      >
        <Camera ref={camera} initialViewState={{ center: [10, 25], zoom: 1 }} />
        <GeoJSONSource id="accuracy" data={circles}>
          <Layer id="accuracy-fill" type="fill" paint={{ "fill-color": ["get", "color"], "fill-opacity": 0.12 }} />
          <Layer
            id="accuracy-line"
            type="line"
            paint={{ "line-color": ["get", "color"], "line-opacity": 0.4, "line-width": 1 }}
          />
        </GeoJSONSource>
        {groups.map((group) => {
          const [person] = group;
          if (group.length > 1) {
            const [west, south, east, north] = boundsOf(group.map((p) => p.location));
            const id = `group:${group.map((p) => p.userId).join(",")}`;
            return (
              <Marker
                key={id}
                id={id}
                lngLat={[(west + east) / 2, (south + north) / 2]}
                accessibilityLabel={`${group.map((p) => p.name).join(", ")}. Zoom in to see each person.`}
                onPress={(e) => {
                  e.stopPropagation();
                  show(group, GROUP_MIN_M);
                }}
              >
                <ClusterMarker people={group} />
              </Marker>
            );
          }
          const { location } = person;
          return (
            <Marker
              key={person.userId}
              id={person.userId}
              lngLat={[location.lng, location.lat]}
              style={{ zIndex: person.isMe ? 2 : 1 }}
              accessibilityLabel={person.isMe ? `${person.name} (you)` : person.name}
              onPress={(e) => {
                e.stopPropagation();
                setSelectedId(person.userId);
              }}
            >
              <MemberMarker
                name={person.name}
                color={person.color}
                // The map can be turned; the arrow has to turn with it.
                heading={location.heading === null ? null : location.heading - view.bearing}
                speed={location.speed}
                freshness={freshness(location.updatedAt, now)}
                approximate={person.approximate}
              />
            </Marker>
          );
        })}
      </Map>

      <View className="absolute inset-x-3 gap-2" style={{ top: insets.top + 48 }} pointerEvents="box-none">
        {failed && (
          <View className="rounded-2xl bg-card p-3">
            <Text className="text-sm text-foreground">The map couldn&apos;t load. Check your connection.</Text>
          </View>
        )}
        {selected && <PersonCard person={selected} now={now} onClose={() => setSelectedId(null)} />}
      </View>

      <View className="absolute right-3 gap-2" style={{ bottom: insets.bottom + 12 }}>
        {people.length > 1 && (
          <MapButton label="Show everyone" onPress={() => show(people, EVERYONE_MIN_M)}>
            Everyone
          </MapButton>
        )}
        {me && (
          <MapButton label="Center on me" onPress={() => flyTo(me.location)}>
            Me
          </MapButton>
        )}
      </View>
    </View>
  );
}

function PersonCard({ person, now, onClose }: { person: MapPerson; now: number; onClose: () => void }) {
  const { location } = person;
  const kmh = location.speed !== null && location.speed >= 1 ? Math.round(location.speed * 3.6) : null;
  return (
    <View className="flex-row items-center gap-3 rounded-2xl bg-card px-4 py-2 shadow-md">
      <View className="flex-1">
        <Text className="text-base font-semibold text-card-foreground" numberOfLines={1}>
          {person.name}
          {person.isMe && " (you)"}
        </Text>
        <Text className="text-sm text-muted-foreground">
          Updated {formatAgo(location.updatedAt, now)}
          {location.accuracy !== null && ` · ${formatAccuracy(location.accuracy)}`}
          {kmh !== null && ` · ${kmh} km/h`}
        </Text>
      </View>
      <TextButton onPress={onClose}>Close</TextButton>
    </View>
  );
}

function MapButton({ label, onPress, children }: { label: string; onPress: () => void; children: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      className="h-11 items-center justify-center self-end rounded-full bg-card px-4 shadow-md active:opacity-70"
    >
      <Text className="text-sm font-semibold text-card-foreground">{children}</Text>
    </Pressable>
  );
}
