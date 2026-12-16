import {
  Camera,
  GeoJSONSource,
  Layer,
  Map,
  Marker,
  type CameraRef,
} from "@maplibre/maplibre-react-native";
import { circleRing, type LatLng } from "@pinpoint/core/geo/distance";
import { formatAccuracy, formatAgo, freshness } from "@pinpoint/core/geo/freshness";
import type { MemberLocation } from "@pinpoint/core/locations";
import { MAP_STYLE_DARK_URL, MAP_STYLE_URL } from "@pinpoint/core/map-style";
import type { Pin } from "@pinpoint/core/pins";
import { isLowBattery, type BatteryInfo } from "@pinpoint/core/presence";
import type { FeatureCollection, Polygon } from "geojson";
import LocateFixed from "lucide-react-native/icons/locate-fixed";
import Maximize from "lucide-react-native/icons/maximize";
import X from "lucide-react-native/icons/x";
import {
  memo,
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import { Platform, Text, useColorScheme, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import type { StopSuggestion } from "@pinpoint/core/stops/types";
import { centerOf, frameOf, toLine, type Line } from "@/lib/bounds";
import { groupNearby } from "@/lib/cluster";
import { markerAt, type MarkerShape } from "@/lib/hit-test";
import { followedAt, useNavigationCamera, type MapNavigation } from "@/lib/use-navigation-camera";
import { batteryPercent } from "./battery-level";
import { IconButton, MapButton } from "./icon";
import { ClusterMarker, MemberMarker } from "./member-marker";
import { NavPuck } from "./nav-puck";
import { PinGroupMarker, PinMarker } from "./pin-marker";
import { RouteLayers, type MapTrips } from "./route-layers";
import { StopNumber } from "./stop-number";

export type MapPerson = {
  userId: string;
  name: string;
  color: string;
  isMe: boolean;
  approximate: boolean;
  location: MemberLocation;
  sos?: boolean;
  battery?: BatteryInfo;
};

/** Places suggested as a stop on the way. */
export type MapSuggestions = {
  items: StopSuggestion[];
  /** The point on the route they were searched around. */
  target: LatLng;
  /** Changes with every search. */
  nonce: number;
};

/** Room to leave for a pin's card when flying to it, so the card doesn't cover the pin. */
const PIN_CARD_HEIGHT = 200;

type Selection = { kind: "member" | "pin" | "suggestion"; id: string };

/** What one marker stands for: one person or pin, or several too close together to tell apart. */
type Target = { at: LatLng; shape: MarkerShape } & (
  | { kind: "member"; group: MapPerson[] }
  | { kind: "pin"; group: Pin[] }
  | { kind: "suggestion"; group: StopSuggestion[] }
);
type MarkerPress = Parameters<NonNullable<ComponentProps<typeof Marker>["onPress"]>>[0];

/** Fly to a person, pin or suggested stop; `nonce` lets the same one be picked twice. */
export type MapFocus = (Selection & { nonce: number }) | null;

const CLOSE_ZOOM = 15;
/** Keeps whole markers inside the frame, not just their centres. */
const MARGIN = 56;
/** Framing never zooms in closer than an area this wide (m): the camera has no zoom limit of its own. */
const EVERYONE_MIN_M = 600;
const ROUTE_MIN_M = 300;
const GROUP_MIN_M = 40;
/** Accuracy circles bigger than this are more noise than help (same as the web). */
const MAX_ACCURACY_CIRCLE_M = 2_000;

export function RoomMap({
  people,
  pins,
  now,
  focus,
  insets,
  placing,
  route,
  trips,
  suggestions,
  navigation,
  onPick,
  onInterrupt,
  pinCard,
  suggestionCard,
  top,
  messageHeight,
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
  /** Your route, before you set off; `nonce` changes with every new one. */
  route: { coordinates: Line; nonce: number } | null;
  /** Everyone's way to the meetup. */
  trips: MapTrips | null;
  suggestions: MapSuggestions | null;
  /** While navigating the map only shows the way: nothing can be picked or opened. */
  navigation: MapNavigation | null;
  onPick: (at: LatLng) => void;
  /** You moved the map yourself while it was following you. */
  onInterrupt: () => void;
  pinCard: (pin: Pin, onClose: () => void) => ReactNode;
  suggestionCard: (stop: StopSuggestion, onClose: () => void) => ReactNode;
  /** Messages shown over the top of the map. */
  top: ReactNode;
  /** Height of a message lying over the map, 0 when there is none. The cards start below it. */
  messageHeight: number;
  /** Buttons shown over the bottom left of the map. */
  actions: ReactNode;
}) {
  const dark = useColorScheme() === "dark";
  const camera = useRef<CameraRef>(null);
  const navigating = navigation !== null;
  const [mapHeight, setMapHeight] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [view, setView] = useState({ zoom: 1, bearing: 0 });
  const [selection, setSelection] = useState<Selection | null>(null);
  const clearSelection = () => setSelection(null);
  const selectedId = selection?.kind === "member" ? selection.id : null;
  const selectedPinId = selection?.kind === "pin" ? selection.id : null;
  const selected = people.find((p) => p.userId === selectedId) ?? null;
  const selectedPin = pins.find((p) => p.id === selectedPinId) ?? null;
  const selectedStop =
    selection?.kind === "suggestion" ? (suggestions?.items.find((s) => s.id === selection.id) ?? null) : null;
  const cardsHidden = placing || navigating;
  const me = people.find((p) => p.isMe) ?? null;

  const flyTo = ({ lng, lat }: LatLng, cardHeight = 0) =>
    camera.current?.flyTo({
      center: [lng, lat],
      zoom: Math.max(view.zoom, CLOSE_ZOOM),
      padding: { top: insets.top + cardHeight, bottom: insets.bottom, left: 0, right: 0 },
      duration: 800,
    });

  /** Frames these places, flat and with north up, in an area at least `minWidth` metres wide. */
  const fit = useCallback(
    (line: Line, minWidth: number) => {
      if (line.length === 0) return;
      camera.current?.fitBounds(frameOf(line, minWidth), {
        bearing: 0,
        pitch: 0,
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
  const show = (points: LatLng[], minWidth: number) => fit(toLine(points), minWidth);
  const places = [...people.map((p) => p.location), ...pins];

  useNavigationCamera(camera, navigation, { height: mapHeight, top: insets.top });

  // Done navigating: lay the map flat again. If there's still a route, the next effect frames it.
  const lastPuck = useRef<LatLng | null>(null);
  useEffect(() => {
    if (navigation) {
      lastPuck.current = navigation.puck;
    } else if (lastPuck.current) {
      const { lng, lat } = lastPuck.current;
      lastPuck.current = null;
      camera.current?.easeTo({
        center: [lng, lat],
        bearing: 0,
        pitch: 0,
        padding: { top: insets.top, bottom: insets.bottom, left: 0, right: 0 },
        duration: 600,
      });
    }
  }, [navigation, insets.top, insets.bottom]);

  // Frame what's new: your route, everyone's trips or the suggested stops.
  const frameSoon = useEffectEvent((what: "route" | "trips" | "suggestions") => {
    if (what === "route" && route) fit(route.coordinates, ROUTE_MIN_M);
    if (what === "trips" && trips) fit(trips.lines.flatMap((l) => l.coordinates), ROUTE_MIN_M);
    if (what === "suggestions" && suggestions) show([suggestions.target, ...suggestions.items], EVERYONE_MIN_M);
  });
  const routeNonce = route && !navigating ? route.nonce : null;
  useEffect(() => {
    if (loaded && routeNonce !== null) frameSoon("route");
  }, [loaded, routeNonce]);
  const tripsKey = trips && !navigating && !route && trips.lines.length > 0 ? trips.frameKey : null;
  useEffect(() => {
    if (loaded && tripsKey !== null) frameSoon("trips");
  }, [loaded, tripsKey]);
  const searchNonce = suggestions && suggestions.items.length > 0 ? suggestions.nonce : null;
  useEffect(() => {
    if (loaded && searchNonce !== null) frameSoon("suggestions");
  }, [loaded, searchNonce]);

  // Frame the pins or the people, whichever comes first, then the people, and again when you join them
  // by sharing. After that the person is in charge of the camera.
  const framed = useRef({ pins: false, people: false, me: false });
  useEffect(() => {
    if (!loaded || places.length === 0) return;
    const was = framed.current;
    const next = { pins: true, people: was.people || people.length > 0, me: me !== null };
    framed.current = next;
    // Routes and trips are framed on their own.
    if (navigating || route || trips) return;
    if (!was.pins || next.people !== was.people || (next.me && !was.me)) {
      show(people.length > 0 ? people.map((p) => p.location) : pins, EVERYONE_MIN_M);
    }
  });

  // Fly to someone or something picked from a list. A pin you just added may take a moment to arrive.
  const focusTarget =
    focus?.kind === "pin"
      ? pins.find((p) => p.id === focus.id)
      : focus?.kind === "suggestion"
        ? suggestions?.items.find((s) => s.id === focus.id)
        : people.find((p) => p.userId === focus?.id)?.location;
  const canFocus = loaded && focusTarget !== undefined;
  useEffect(() => {
    if (!focus || !canFocus) return;
    setSelection({ kind: focus.kind, id: focus.id });
    flyTo(focusTarget, focus.kind === "member" ? 0 : PIN_CARD_HEIGHT);
    // Only for a new request, not for every move they make.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canFocus, focus]);

  const memberTargets = useMemo(
    () =>
      groupNearby(
        // While navigating you're the arrow.
        navigating ? people.filter((p) => !p.isMe) : people,
        view.zoom,
        (p) => p.location,
        (p) => p.isMe || p.sos === true || p.userId === selectedId,
      ).map(
        (group): Target & { kind: "member" } => ({
          kind: "member",
          group,
          at: centerOf(toLine(group.map((p) => p.location))),
          shape: "bubble",
        }),
      ),
    [people, navigating, view.zoom, selectedId],
  );
  const pinTargets = useMemo(
    () =>
      groupNearby(pins, view.zoom, (p) => p, (p) => p.id === selectedPinId).map(
        (group): Target & { kind: "pin" } => ({
          kind: "pin",
          group,
          at: centerOf(toLine(group)),
          shape: group.length > 1 ? "bubble" : "pin",
        }),
      ),
    [pins, view.zoom, selectedPinId],
  );

  const stopTargets = useMemo(
    () =>
      (suggestions?.items ?? []).map((stop): Target & { kind: "suggestion" } => ({
        kind: "suggestion",
        group: [stop],
        at: stop,
        shape: "bubble",
      })),
    [suggestions],
  );

  const open = (target: Target) => {
    if (target.kind === "suggestion") {
      setSelection({ kind: "suggestion", id: target.group[0].id });
    } else if (target.group.length > 1) {
      show(target.kind === "pin" ? target.group : target.group.map((p) => p.location), GROUP_MIN_M);
    } else if (target.kind === "pin") {
      setSelection({ kind: "pin", id: target.group[0].id });
    } else {
      setSelection({ kind: "member", id: target.group[0].userId });
    }
  };
  const handlePress = (e: MarkerPress, pressed: Target) => {
    // While placing a pin, let the map have the tap: this spot is as good as any.
    if (cardsHidden) return;
    e.stopPropagation();
    // Only Android says where the finger was; on iOS this is the marker's own position, and the
    // system has already picked the topmost one.
    const [lng, lat] = e.nativeEvent.lngLat;
    // Topmost first: people are drawn over stops and pins, and lone markers over groups.
    const touched =
      Platform.OS === "ios"
        ? null
        : markerAt<Target>({ lng, lat }, [...pinTargets, ...stopTargets, ...memberTargets].reverse(), view);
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
    <View className="flex-1" onLayout={(e) => setMapHeight(e.nativeEvent.layout.height)}>
      <Map
        style={{ flex: 1 }}
        mapStyle={dark ? MAP_STYLE_DARK_URL : MAP_STYLE_URL}
        logo={false}
        attributionPosition={
          navigation ? { bottom: navigation.footerHeight + 8, left: 12 } : { top: insets.top + 8, left: 12 }
        }
        compass={!navigating}
        compassPosition={{ top: insets.top + 8, right: 12 }}
        onDidFinishLoadingMap={() => {
          setLoaded(true);
          setFailed(false);
        }}
        onDidFailLoadingMap={() => setFailed(true)}
        onRegionWillChange={({ nativeEvent }) => {
          if (navigation?.following && nativeEvent.userInteraction) onInterrupt();
        }}
        onRegionDidChange={({ nativeEvent: { zoom, bearing } }) => setView({ zoom, bearing })}
        onPress={({ nativeEvent: { lngLat } }) => {
          if (placing) onPick({ lng: lngLat[0], lat: lngLat[1] });
          else clearSelection();
        }}
        onLongPress={({ nativeEvent: { lngLat } }) => {
          if (!navigating) onPick({ lng: lngLat[0], lat: lngLat[1] });
        }}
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
        <RouteLayers
          route={route?.coordinates ?? null}
          travelled={navigation?.travelled ?? null}
          ahead={navigation?.ahead ?? null}
          trips={trips}
        />
        <PinMarkers targets={pinTargets} selectedId={selectedPinId} onPress={onMarkerPress} />
        {stopTargets.map((target, i) => {
          const [stop] = target.group;
          return (
            <Marker
              key={stop.id}
              id={`stop:${stop.id}`}
              lngLat={[stop.lng, stop.lat]}
              style={{ zIndex: 1 }}
              accessibilityLabel={`Suggested stop ${i + 1}: ${stop.name}`}
              onPress={(e) => onMarkerPress(e, target)}
            >
              <View className="size-11 items-center justify-center">
                <StopNumber>{i + 1}</StopNumber>
              </View>
            </Marker>
          );
        })}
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
              style={{ zIndex: person.sos ? 4 : person.isMe ? 3 : 2 }}
              accessibilityLabel={describe(person)}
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
                sos={person.sos ?? false}
                battery={person.battery}
              />
            </Marker>
          );
        })}
        {navigation?.puck && !navigation.following && (
          <Marker
            id="navigating"
            lngLat={[navigation.puck.lng, navigation.puck.lat]}
            style={{ zIndex: 5 }}
            accessibilityLabel="You"
          >
            <NavPuck bearing={navigation.puck.bearing - view.bearing} />
          </Marker>
        )}
      </Map>

      {/* The map moves under the arrow, so it stays still instead of trailing behind the camera. */}
      {navigation?.puck && navigation.following && (
        <Animated.View
          entering={FadeIn.delay(700)}
          pointerEvents="none"
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            alignItems: "center",
            top: followedAt(mapHeight, navigation.footerHeight) - 28,
          }}
        >
          <NavPuck />
        </Animated.View>
      )}

      <View
        className="absolute inset-x-3 gap-2"
        style={{ top: insets.top + (navigating ? 160 : Math.max(COMPASS_SPACE, messageHeight + 12)) }}
        pointerEvents="box-none"
      >
        {failed && (
          <View className="rounded-2xl bg-card p-3">
            <Text className="text-sm text-foreground">The map couldn&apos;t load. Check your connection.</Text>
          </View>
        )}
        {top}
        {!cardsHidden && selected && <PersonCard person={selected} now={now} onClose={clearSelection} />}
        {!cardsHidden && selectedPin && pinCard(selectedPin, clearSelection)}
        {!cardsHidden && selectedStop && suggestionCard(selectedStop, clearSelection)}
      </View>

      {!navigating && (
        <View
          className="absolute inset-x-3 flex-row items-end justify-between"
          style={{ bottom: insets.bottom + 12 }}
          pointerEvents="box-none"
        >
          <View className="gap-2" pointerEvents="box-none">
            {actions}
          </View>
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
      )}
    </View>
  );
}

const COMPASS_SPACE = 48;

const describe = ({ name, isMe, sos, battery }: MapPerson) =>
  [
    isMe ? `${name} (you)` : name,
    ...(sos ? ["SOS"] : []),
    ...(battery && isLowBattery(battery) ? [`battery ${batteryPercent(battery)}`] : []),
  ].join(", ");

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
          {person.battery && ` · battery ${batteryPercent(person.battery)}${person.battery.charging ? ", charging" : ""}`}
        </Text>
      </View>
      <IconButton icon={X} label="Close person" onPress={onClose} />
    </View>
  );
}
