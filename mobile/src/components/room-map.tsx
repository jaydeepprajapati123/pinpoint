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
import type { Pin } from "@pinpoint/core/pins";
import type { FeatureCollection, Polygon } from "geojson";
import LocateFixed from "lucide-react-native/icons/locate-fixed";
import Maximize from "lucide-react-native/icons/maximize";
import X from "lucide-react-native/icons/x";
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import { Platform, Text, useColorScheme, View } from "react-native";
import { groupNearby } from "@/lib/cluster";
import { markerAt, type MarkerShape } from "@/lib/hit-test";
import { IconButton, MapButton } from "./icon";
import { ClusterMarker, MemberMarker } from "./member-marker";
import { PinGroupMarker, PinMarker } from "./pin-marker";

export type MapPerson = {
  userId: string;
  name: string;
  color: string;
  isMe: boolean;
  approximate: boolean;
  location: MemberLocation;
};

/** Room to leave for a pin's card when flying to it, so the card doesn't cover the pin. */
const PIN_CARD_HEIGHT = 200;

type Selection = { kind: "member" | "pin"; id: string };

/** What one marker stands for: one person or pin, or several too close together to tell apart. */
type Target = { at: LatLng; shape: MarkerShape } & (
  | { kind: "member"; group: MapPerson[] }
  | { kind: "pin"; group: Pin[] }
);
type MarkerPress = Parameters<NonNullable<ComponentProps<typeof Marker>["onPress"]>>[0];

/** Fly to a person or pin; `nonce` lets the same one be picked twice. */
export type MapFocus = (Selection & { nonce: number }) | null;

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
  pins,
  now,
  focus,
  insets,
  placing,
  onPick,
  pinCard,
  top,
  actions,
}: {
  people: MapPerson[];
  pins: Pin[];
  now: number;
  focus: MapFocus;
  /** Height covered by the header and the bottom sheet, so the camera works around them. */
  insets: { top: number; bottom: number };
  /** True while the next tap picks the spot for a new pin. Holding a finger on the map always does. */
  placing: boolean;
  onPick: (at: LatLng) => void;
  pinCard: (pin: Pin, onClose: () => void) => ReactNode;
  /** Messages shown over the top of the map. */
  top: ReactNode;
  /** Buttons shown over the bottom left of the map. */
  actions: ReactNode;
}) {
  const dark = useColorScheme() === "dark";
  const camera = useRef<CameraRef>(null);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [view, setView] = useState({ zoom: 1, bearing: 0 });
  const [selection, setSelection] = useState<Selection | null>(null);
  const clearSelection = () => setSelection(null);
  const selectedId = selection?.kind === "member" ? selection.id : null;
  const selectedPinId = selection?.kind === "pin" ? selection.id : null;
  const selected = people.find((p) => p.userId === selectedId) ?? null;
  const selectedPin = pins.find((p) => p.id === selectedPinId) ?? null;
  const me = people.find((p) => p.isMe) ?? null;

  const flyTo = ({ lng, lat }: LatLng, cardHeight = 0) =>
    camera.current?.flyTo({
      center: [lng, lat],
      zoom: Math.max(view.zoom, CLOSE_ZOOM),
      padding: { top: insets.top + cardHeight, bottom: insets.bottom, left: 0, right: 0 },
      duration: 800,
    });

  /** Frames these places, in an area at least `minWidth` metres wide. */
  const show = useCallback(
    (points: LatLng[], minWidth: number) => {
      if (points.length === 0) return;
      const center = centerOf(points);
      const edges = [0, 90, 180, 270].map((bearing) => destination(center, bearing, minWidth / 2));
      camera.current?.fitBounds(boundsOf([...points, ...edges]), {
        padding: {
          top: insets.top + MARGIN,
          bottom: insets.bottom + MARGIN,
          left: MARGIN,
          right: MARGIN,
        },
        duration: 800,
      });
    },
    [insets.top, insets.bottom],
  );
  const places = [...people.map((p) => p.location), ...pins];

  // Frame the pins or the people, whichever comes first, then the people, and again when you join them
  // by sharing. After that the person is in charge of the camera.
  const framed = useRef({ pins: false, people: false, me: false });
  useEffect(() => {
    if (!loaded || places.length === 0) return;
    const was = framed.current;
    const next = { pins: true, people: was.people || people.length > 0, me: me !== null };
    framed.current = next;
    if (!was.pins || next.people !== was.people || (next.me && !was.me)) {
      show(people.length > 0 ? people.map((p) => p.location) : pins, EVERYONE_MIN_M);
    }
  });

  // Fly to someone or something picked from a list. A pin you just added may take a moment to arrive.
  const focusTarget =
    focus?.kind === "pin"
      ? pins.find((p) => p.id === focus.id)
      : people.find((p) => p.userId === focus?.id)?.location;
  const canFocus = loaded && focusTarget !== undefined;
  useEffect(() => {
    if (!focus || !canFocus) return;
    setSelection({ kind: focus.kind, id: focus.id });
    flyTo(focusTarget, focus.kind === "pin" ? PIN_CARD_HEIGHT : 0);
    // Only for a new request, not for every move they make.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canFocus, focus]);

  const memberTargets = useMemo(
    () =>
      groupNearby(people, view.zoom, (p) => p.location, (p) => p.isMe || p.userId === selectedId).map(
        (group): Target & { kind: "member" } => ({
          kind: "member",
          group,
          at: centerOf(group.map((p) => p.location)),
          shape: "bubble",
        }),
      ),
    [people, view.zoom, selectedId],
  );
  const pinTargets = useMemo(
    () =>
      groupNearby(pins, view.zoom, (p) => p, (p) => p.id === selectedPinId).map(
        (group): Target & { kind: "pin" } => ({
          kind: "pin",
          group,
          at: centerOf(group),
          shape: group.length > 1 ? "bubble" : "pin",
        }),
      ),
    [pins, view.zoom, selectedPinId],
  );

  const open = (target: Target) => {
    if (target.group.length > 1) {
      show(target.kind === "pin" ? target.group : target.group.map((p) => p.location), GROUP_MIN_M);
    } else if (target.kind === "pin") {
      setSelection({ kind: "pin", id: target.group[0].id });
    } else {
      setSelection({ kind: "member", id: target.group[0].userId });
    }
  };
  const handlePress = (e: MarkerPress, pressed: Target) => {
    // While placing a pin, let the map have the tap: this spot is as good as any.
    if (placing) return;
    e.stopPropagation();
    // Only Android says where the finger was; on iOS this is the marker's own position, and the
    // system has already picked the topmost one.
    const [lng, lat] = e.nativeEvent.lngLat;
    // Topmost first: people are drawn over pins, and lone markers over groups.
    const touched =
      Platform.OS === "ios"
        ? null
        : markerAt<Target>({ lng, lat }, [...pinTargets, ...memberTargets].reverse(), view);
    open(touched ?? pressed);
  };
  // Never changes, so the pins aren't redrawn for it.
  const latestPress = useRef(handlePress);
  useEffect(() => {
    latestPress.current = handlePress;
  });
  const onMarkerPress = useCallback((e: MarkerPress, pressed: Target) => latestPress.current(e, pressed), []);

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
        onPress={({ nativeEvent: { lngLat } }) => {
          if (placing) onPick({ lng: lngLat[0], lat: lngLat[1] });
          else clearSelection();
        }}
        onLongPress={({ nativeEvent: { lngLat } }) => onPick({ lng: lngLat[0], lat: lngLat[1] })}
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
        <PinMarkers targets={pinTargets} selectedId={selectedPinId} onPress={onMarkerPress} />
        {memberTargets.map((target) => {
          const { group, at } = target;
          const [person] = group;
          if (group.length > 1) {
            const id = `group:${group.map((p) => p.userId).join(",")}`;
            return (
              <Marker
                key={id}
                id={id}
                lngLat={[at.lng, at.lat]}
                accessibilityLabel={`${group.map((p) => p.name).join(", ")}. Zoom in to see each person.`}
                style={{ zIndex: 2 }}
                onPress={(e) => onMarkerPress(e, target)}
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
              style={{ zIndex: person.isMe ? 3 : 2 }}
              accessibilityLabel={person.isMe ? `${person.name} (you)` : person.name}
              onPress={(e) => onMarkerPress(e, target)}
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
        {top}
        {!placing && selected && <PersonCard person={selected} now={now} onClose={clearSelection} />}
        {!placing && selectedPin && pinCard(selectedPin, clearSelection)}
      </View>

      <View
        className="absolute inset-x-3 flex-row items-end justify-between"
        style={{ bottom: insets.bottom + 12 }}
        pointerEvents="box-none"
      >
        <View className="flex-row gap-2">{actions}</View>
        <View className="flex-row gap-2">
          {places.length > 1 && (
            <MapButton
              icon={Maximize}
              label="Show everyone and all pins"
              onPress={() => {
                // An open card would cover some of them.
                clearSelection();
                show(places, EVERYONE_MIN_M);
              }}
            />
          )}
          {me && <MapButton icon={LocateFixed} label="Center on me" onPress={() => flyTo(me.location)} />}
        </View>
      </View>
    </View>
  );
}

/** Kept apart from the people so the pins aren't redrawn every time someone moves. */
const PinMarkers = memo(function PinMarkers({
  targets,
  selectedId,
  onPress,
}: {
  targets: (Target & { kind: "pin" })[];
  selectedId: string | null;
  onPress: (e: MarkerPress, pressed: Target) => void;
}) {
  return targets.map((target) => {
    const { group, at } = target;
    const [pin] = group;
    if (group.length > 1) {
      const id = `pins:${group.map((p) => p.id).join(",")}`;
      return (
        <Marker
          key={id}
          id={id}
          lngLat={[at.lng, at.lat]}
          accessibilityLabel={`${group.length} pins. Zoom in to see each one.`}
          onPress={(e) => onPress(e, target)}
        >
          <PinGroupMarker count={group.length} />
        </Marker>
      );
    }
    return (
      <Marker
        key={pin.id}
        id={pin.id}
        lngLat={[pin.lng, pin.lat]}
        anchor="bottom"
        style={{ zIndex: pin.id === selectedId ? 1 : 0 }}
        accessibilityLabel={`Pin: ${pin.title}`}
        onPress={(e) => onPress(e, target)}
      >
        <PinMarker pin={pin} selected={pin.id === selectedId} />
      </Marker>
    );
  });
});

function centerOf(points: LatLng[]): LatLng {
  const [west, south, east, north] = boundsOf(points);
  return { lat: (south + north) / 2, lng: (west + east) / 2 };
}

function PersonCard({ person, now, onClose }: { person: MapPerson; now: number; onClose: () => void }) {
  const { location } = person;
  const kmh = location.speed !== null && location.speed >= 1 ? Math.round(location.speed * 3.6) : null;
  return (
    <View className="flex-row items-center gap-3 rounded-2xl bg-card py-2 pl-4 pr-2 shadow-md">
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
      <IconButton icon={X} label="Close person" onPress={onClose} />
    </View>
  );
}
