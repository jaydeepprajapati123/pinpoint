"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import {
  Layer,
  Map,
  Marker,
  Popup,
  Source,
  type MapLayerMouseEvent,
  type MapLayerTouchEvent,
  type MapRef,
} from "@vis.gl/react-maplibre";
import { Compass, LocateFixed, Minus, Plus, Users } from "lucide-react";
import { getVersion, Marker as GlMarker, setWorkerUrl, type Map as GlMap } from "maplibre-gl";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Feature, FeatureCollection, LineString, Point, Polygon } from "geojson";
import { Button } from "@/components/ui/button";
import { circleRing } from "@pinpoint/core/geo/distance";
import { formatAccuracy, formatAgo, freshness } from "@pinpoint/core/geo/freshness";
import type { MemberLocation } from "@pinpoint/core/locations";
import { MAP_STYLE_DARK_URL, MAP_STYLE_URL } from "@pinpoint/core/map-style";
import { useTheme } from "@/lib/theme";
import type { Pin } from "@pinpoint/core/pins";
import { PinDetails, type OnTheWay } from "@/components/pins/pin-details";
import type { ReactionEmoji, ReactionSummary } from "@pinpoint/core/reactions";
import { PinMarker } from "@/components/pins/pin-marker";
import { formatDetour } from "@pinpoint/core/stops/client";
import type { StopSuggestion } from "@pinpoint/core/stops/types";
import { cn } from "@/lib/utils";
import { ClusterMarker, MemberMarker } from "./member-marker";

export type MapPerson = {
  userId: string;
  name: string;
  color: string;
  isMe: boolean;
  location: MemberLocation;
  battery?: { level: number; charging: boolean };
  sos?: boolean;
  approximate?: boolean;
};

export type MapPin = {
  pin: Pin;
  authorName: string;
  isMine: boolean;
  /** Creator, or the room owner for shared pins. */
  canDelete: boolean;
  /** Members navigating here who share their ETA, soonest first. */
  onTheWay?: OnTheWay[];
  /** Reactions on the pin; undefined when reactions aren't available. */
  reactions?: ReactionSummary[];
};

type Selection = { kind: "member" | "pin" | "suggestion"; id: string };

/** Fly to a member or pin and open its popup; `nonce` lets the same thing be focused twice. */
export type MapFocus = (Selection & { nonce: number }) | null;

/** Everyone's way to the meetup, drawn together. */
export type MapTrips = {
  /** One line per trip, in the colours of the people on it (two or more: they travel together). */
  lines: { coordinates: [number, number][]; colors: string[] }[];
  /** The map frames the trips whenever this changes. */
  frameKey: string;
};

type Props = {
  people: MapPerson[];
  pins: MapPin[];
  now: number;
  focus: MapFocus;
  /** While true, the next click on the map picks a spot (the "Add pin" button). */
  placing: boolean;
  /** A spot was picked: right-click, long-press, or a click while `placing`. */
  onPickLocation: (at: { lat: number; lng: number }) => void;
  onEditPin: (pin: Pin) => void;
  onDeletePin: (pin: Pin) => void;
  onDirections: (pin: Pin) => void;
  /** Add (on) or remove your emoji reaction on a pin. */
  onReact?: (pin: Pin, emoji: ReactionEmoji, on: boolean) => void;
  /** Route to draw; the map re-frames whenever `nonce` changes. */
  route: { coordinates: [number, number][]; nonce: number } | null;
  /** Everyone's trips to the meetup; hidden while a route of your own is shown. */
  trips: MapTrips | null;
  /** Suggested stops to show; the map frames them whenever `nonce` changes. */
  suggestions: { items: StopSuggestion[]; target: { lat: number; lng: number }; nonce: number } | null;
  /** Null when no more stops can be added. */
  onAddSuggestion: ((suggestion: StopSuggestion) => void) | null;
  /** Space covered by floating UI (top bar, bottom sheet, side panel), so the camera works around it. */
  insets: MapInsets;
  /** Turn-by-turn mode: a tilted camera that follows you along the route. */
  navigation: MapNavigation | null;
  /** You panned the map while it was following you during navigation. */
  onNavigationInterrupt: () => void;
};

export type MapInsets = { top: number; bottom: number; left: number };

export type MapNavigation = {
  puck: { lat: number; lng: number; bearing: number } | null;
  following: boolean;
  remaining: [number, number][];
  travelled: [number, number][];
  zoom: number;
  /** Bottom area covered by the navigation footer. */
  bottomInset: number;
  /** Changes when the route overview is requested. */
  overviewNonce: number;
};

const LONG_PRESS_MS = 550;
/** A finger that drifts further than this (px) is panning, not long-pressing. */
const LONG_PRESS_SLOP_PX = 10;

// Served from /public/vendor (copied by scripts/copy-maplibre-worker.mjs); the version busts caches on upgrade.
setWorkerUrl(`/vendor/maplibre-gl-worker.mjs?v=${getVersion()}`);

const WORLD_VIEW = { longitude: 10, latitude: 25, zoom: 1.2 };
// Added to the insets (map padding): room for the round map buttons on the right.
// Generous enough for member bubbles (46 px) and their speed tags.
const FIT_PADDING = { top: 72, left: 56, right: 80, bottom: 64 };
/** Camera tilt while navigating, like a sat-nav. */
const NAV_PITCH = 55;
/** How long the puck glides between GPS fixes (ms). */
const PUCK_GLIDE_MS = 950;
const CLOSE_ZOOM = 15;
/** Members closer than this on screen (px) merge into one bubble. */
const CLUSTER_PX = 44;
/** From this zoom up, everyone gets their own bubble even if they overlap. */
const NO_CLUSTER_ZOOM = 18;
/** Space between the lines of trips on the same road (px). */
const TRIP_GAP_PX = 7;
/** Accuracy circles bigger than this are more noise than help. */
const MAX_ACCURACY_CIRCLE_M = 2_000;

/**
 * Next keeps a page you navigate away from alive (React <Activity>) and re-runs its effects when you
 * come back. The map library then rebuilds its map in an effect that runs *after* the markers' effects,
 * so markers attach to the old, removed map and vanish. Remounting the whole map on return avoids that.
 */
export default function RoomMap(props: Props) {
  const [generation, setGeneration] = useState(0);
  const hidden = useRef<"pending" | "hidden" | null>(null);

  useEffect(() => {
    if (hidden.current === "hidden") {
      // Shown again after a real hide: start over with a fresh map.
      setGeneration((g) => g + 1);
    }
    hidden.current = null;
    return () => {
      // Strict Mode (dev) also runs cleanup + setup, but back to back in the same task; only a cleanup
      // that isn't followed by setup before the next task is a real hide.
      hidden.current = "pending";
      window.setTimeout(() => {
        if (hidden.current === "pending") hidden.current = "hidden";
      });
    };
  }, []);

  return <RoomMapView key={generation} {...props} />;
}

function RoomMapView({
  people,
  pins,
  now,
  focus,
  placing,
  onPickLocation,
  onEditPin,
  onDeletePin,
  onDirections,
  onReact,
  route,
  trips,
  suggestions,
  onAddSuggestion,
  insets,
  navigation,
  onNavigationInterrupt,
}: Props) {
  const mapRef = useRef<MapRef>(null);
  const { resolved: resolvedTheme } = useTheme();
  const [loaded, setLoaded] = useState(false);
  const [rotated, setRotated] = useState(false);
  const navigating = navigation !== null;
  const [selection, setSelection] = useState<Selection | null>(null);
  const fitted = useRef(false);
  const longPress = useRef<{ timer: number; x: number; y: number } | null>(null);

  const selectedPerson =
    selection?.kind === "member" ? people.find((p) => p.userId === selection.id) : undefined;
  const selectedPin = selection?.kind === "pin" ? pins.find((p) => p.pin.id === selection.id) : undefined;
  const selectedSuggestion =
    selection?.kind === "suggestion" ? suggestions?.items.find((s) => s.id === selection.id) : undefined;
  const me = people.find((p) => p.isMe) ?? null;

  // Re-group overlapping members after each pan or zoom (the map instance is kept in state for this).
  const [glMap, setGlMap] = useState<GlMap | null>(null);
  const [viewVersion, setViewVersion] = useState(0);
  const selectedId = selection?.kind === "member" ? selection.id : null;
  const groups = useMemo<MapPerson[][]>(() => {
    const map = glMap;
    if (!map || navigating || map.getZoom() >= NO_CLUSTER_ZOOM) return people.map((p) => [p]);
    const out: { x: number; y: number; members: MapPerson[] }[] = [];
    const solo: MapPerson[][] = [];
    for (const p of people) {
      // You, an SOS and whoever is selected always stand alone.
      if (p.isMe || p.sos || p.userId === selectedId) {
        solo.push([p]);
        continue;
      }
      const { x, y } = map.project([p.location.lng, p.location.lat]);
      const near = out.find((g) => Math.hypot(g.x - x, g.y - y) < CLUSTER_PX);
      if (near) near.members.push(p);
      else out.push({ x, y, members: [p] });
    }
    return [...out.map((g) => g.members), ...solo];
    // viewVersion: recompute after the camera moves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [people, glMap, navigating, selectedId, viewVersion]);

  /** Zoom in on a group of members until they separate. */
  const openCluster = (members: MapPerson[]) => {
    const map = mapRef.current;
    if (!map) return;
    const lngs = members.map((m) => m.location.lng);
    const lats = members.map((m) => m.location.lat);
    map.fitBounds(
      [
        [Math.min(...lngs), Math.min(...lats)],
        [Math.max(...lngs), Math.max(...lats)],
      ],
      { padding: { top: 120, bottom: 120, left: 120, right: 120 }, maxZoom: NO_CLUSTER_ZOOM },
    );
  };

  const accuracyCircles = useMemo<FeatureCollection<Polygon, { color: string }>>(
    () => ({
      type: "FeatureCollection",
      features: people
        .filter((p) => p.location.accuracy && p.location.accuracy <= MAX_ACCURACY_CIRCLE_M)
        .map((p) => ({
          type: "Feature",
          properties: { color: p.color },
          geometry: { type: "Polygon", coordinates: [circleRing(p.location, p.location.accuracy!)] },
        })),
    }),
    [people],
  );

  const routeLine = useMemo<Feature<LineString> | null>(
    () =>
      route
        ? {
            type: "Feature",
            properties: {},
            geometry: { type: "LineString", coordinates: route.coordinates },
          }
        : null,
    [route],
  );
  const routeStart = useMemo<Feature<Point> | null>(
    () =>
      route
        ? { type: "Feature", properties: {}, geometry: { type: "Point", coordinates: route.coordinates[0] } }
        : null,
    [route],
  );

  // Trips run side by side where they share a road (usually the last stretch), so each stays visible.
  const tripLines = useMemo<FeatureCollection<LineString> | null>(
    () =>
      trips && {
        type: "FeatureCollection",
        features: trips.lines.map(({ coordinates, colors }, i) => ({
          type: "Feature",
          properties: {
            color: colors[0],
            // Avatar colours can repeat; a shared trip should still look shared.
            second: colors.length > 1 ? (colors.find((c) => c !== colors[0]) ?? "#ffffff") : "",
            offset: (i - (trips.lines.length - 1) / 2) * TRIP_GAP_PX,
          },
          geometry: { type: "LineString", coordinates },
        })),
      },
    [trips],
  );

  const points = [...people.map((p) => p.location), ...pins.map((p) => p.pin)];

  /** Frames every member and pin. */
  const showEveryone = (animate = true) => {
    const map = mapRef.current;
    if (!map || points.length === 0) return;
    if (points.length === 1) {
      const { lng, lat } = points[0];
      map.flyTo({ center: [lng, lat], zoom: Math.max(map.getZoom(), CLOSE_ZOOM), animate });
      return;
    }
    const lngs = points.map((p) => p.lng);
    const lats = points.map((p) => p.lat);
    map.fitBounds(
      [
        [Math.min(...lngs), Math.min(...lats)],
        [Math.max(...lngs), Math.max(...lats)],
      ],
      { padding: FIT_PADDING, maxZoom: 16, animate },
    );
  };

  // Frame everyone the first time positions or pins are available.
  useEffect(() => {
    if (!loaded || fitted.current || points.length === 0) return;
    fitted.current = true;
    showEveryone(false);
  });

  // Frame each new route.
  const routeNonce = route?.nonce;
  useEffect(() => {
    const map = mapRef.current;
    if (!loaded || !map || !route || navigating) return;
    const lngs = route.coordinates.map((c) => c[0]);
    const lats = route.coordinates.map((c) => c[1]);
    map.fitBounds(
      [
        [Math.min(...lngs), Math.min(...lats)],
        [Math.max(...lngs), Math.max(...lats)],
      ],
      { padding: FIT_PADDING, maxZoom: 17 },
    );
    // Only when a new route arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, routeNonce]);

  // Frame everyone's trips when they first appear (not each time they're updated).
  const tripsFrameKey = trips?.frameKey;
  useEffect(() => {
    const map = mapRef.current;
    const line = trips?.lines.flatMap((t) => t.coordinates) ?? [];
    if (!loaded || !map || navigating || line.length < 2) return;
    let [west, south, east, north] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [lng, lat] of line) {
      west = Math.min(west, lng);
      south = Math.min(south, lat);
      east = Math.max(east, lng);
      north = Math.max(north, lat);
    }
    map.fitBounds([west, south, east, north], { padding: FIT_PADDING, maxZoom: 16 });
    // Only for a new meetup or travel mode.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, tripsFrameKey]);

  // Frame each new set of suggestions together with the spot they were searched around.
  const suggestionsNonce = suggestions?.nonce;
  useEffect(() => {
    const map = mapRef.current;
    if (!loaded || !map || !suggestions || suggestions.items.length === 0) return;
    const pts = [suggestions.target, ...suggestions.items];
    map.fitBounds(
      [
        [Math.min(...pts.map((p) => p.lng)), Math.min(...pts.map((p) => p.lat))],
        [Math.max(...pts.map((p) => p.lng)), Math.max(...pts.map((p) => p.lat))],
      ],
      { padding: FIT_PADDING, maxZoom: 16 },
    );
    // Only when new suggestions arrive.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, suggestionsNonce]);

  // Fly to a member, pin or suggestion picked from a list.
  useEffect(() => {
    if (!loaded || !focus) return;
    const target =
      focus.kind === "member"
        ? people.find((p) => p.userId === focus.id)?.location
        : focus.kind === "pin"
          ? pins.find((p) => p.pin.id === focus.id)?.pin
          : suggestions?.items.find((s) => s.id === focus.id);
    const map = mapRef.current;
    if (!target || !map) return;
    map.flyTo({ center: [target.lng, target.lat], zoom: Math.max(map.getZoom(), CLOSE_ZOOM) });
    setSelection({ kind: focus.kind, id: focus.id });
    // Only react to new focus requests, not to every position update.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, focus]);

  // Keep the camera's centre inside the uncovered part of the map (above the sheet, beside the panel).
  const { top: insetTop, bottom: insetBottom, left: insetLeft } = insets;
  const wasNavigating = useRef(false);
  useEffect(() => {
    const map = mapRef.current;
    if (!loaded || !map) return;
    if (navigating) {
      wasNavigating.current = true;
      return;
    }
    const padding = { top: insetTop, bottom: insetBottom, left: insetLeft, right: 0 };
    if (wasNavigating.current) {
      // Leaving navigation: flatten the camera and go back to north-up in the same move.
      wasNavigating.current = false;
      map.easeTo({ padding, pitch: 0, bearing: 0, duration: 600 });
    } else {
      map.easeTo({ padding, duration: 300 });
    }
  }, [loaded, navigating, insetTop, insetBottom, insetLeft]);

  // Show the compass once the map is rotated or tilted.
  useEffect(() => {
    const map = mapRef.current?.getMap();
    if (!loaded || !map) return;
    const update = () => setRotated(Math.abs(map.getBearing()) > 1 || map.getPitch() > 1);
    map.on("rotate", update);
    map.on("pitch", update);
    return () => {
      map.off("rotate", update);
      map.off("pitch", update);
    };
  }, [loaded]);

  // Panning while navigating stops the camera following you (a "Re-center" button brings it back).
  const interrupt = useRef(onNavigationInterrupt);
  useEffect(() => {
    interrupt.current = onNavigationInterrupt;
  });
  useEffect(() => {
    const map = mapRef.current?.getMap();
    if (!loaded || !map || !navigating) return;
    const onDrag = (e: { originalEvent?: unknown }) => {
      if (e.originalEvent) interrupt.current();
    };
    map.on("dragstart", onDrag);
    return () => {
      map.off("dragstart", onDrag);
    };
  }, [loaded, navigating]);

  // Enter and leave the navigation camera.
  const navZoom = navigation?.zoom ?? CLOSE_ZOOM;
  const navBottom = navigation?.bottomInset ?? 0;
  useEffect(() => {
    const map = mapRef.current;
    if (!loaded || !map) return;
    if (navigating) {
      const h = map.getContainer().clientHeight;
      map.easeTo({
        pitch: NAV_PITCH,
        zoom: navZoom,
        padding: { top: Math.round(h * 0.42), bottom: navBottom, left: 0, right: 0 },
        duration: 900,
      });
    }
    // Only when navigation starts or stops.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, navigating]);

  // Route overview while navigating.
  const overviewNonce = navigation?.overviewNonce ?? 0;
  useEffect(() => {
    const map = mapRef.current;
    if (!loaded || !map || !navigation || overviewNonce === 0) return;
    const line = navigation.remaining.length > 1 ? navigation.remaining : (route?.coordinates ?? []);
    if (line.length < 2) return;
    map.fitBounds(
      [
        [Math.min(...line.map((c) => c[0])), Math.min(...line.map((c) => c[1]))],
        [Math.max(...line.map((c) => c[0])), Math.max(...line.map((c) => c[1]))],
      ],
      { padding: 60, pitch: 0, bearing: 0, maxZoom: 17 },
    );
    // Only on a new overview request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, overviewNonce]);

  // The navigation puck: an arrow that glides between fixes; the camera rides along while following.
  const puckTarget = navigation?.puck ?? null;
  const following = navigation?.following ?? false;
  const glide = useRef<{
    marker: GlMarker | null;
    from: { lat: number; lng: number; bearing: number } | null;
    to: { lat: number; lng: number; bearing: number } | null;
    drawn: { lat: number; lng: number; bearing: number } | null;
    at: number;
    frame: number;
    following: boolean;
  }>({ marker: null, from: null, to: null, drawn: null, at: 0, frame: 0, following: false });

  useEffect(() => {
    const map = mapRef.current?.getMap();
    const g = glide.current;
    if (!loaded || !map || !navigating) return;
    const el = document.createElement("div");
    el.className = "nav-puck";
    el.innerHTML =
      '<svg viewBox="0 0 48 48" width="48" height="48" aria-hidden="true"><circle cx="24" cy="24" r="20" fill="white" opacity="0.95"/><circle cx="24" cy="24" r="20" fill="none" stroke="rgb(15 23 42 / 0.12)"/><path d="M24 9 L35 36 L24 30 L13 36 Z" fill="var(--route)" stroke="white" stroke-width="2" stroke-linejoin="round"/></svg>';
    el.style.filter = "drop-shadow(0 2px 6px rgb(15 23 42 / 0.35))";
    const marker = new GlMarker({ element: el, rotationAlignment: "map", pitchAlignment: "map" });
    g.marker = marker;
    let added = false;

    const tick = () => {
      g.frame = requestAnimationFrame(tick);
      if (!g.to) return;
      const t = g.from ? Math.min(1, (performance.now() - g.at) / PUCK_GLIDE_MS) : 1;
      const from = g.from ?? g.to;
      let dBearing = ((g.to.bearing - from.bearing + 540) % 360) - 180;
      if (!Number.isFinite(dBearing)) dBearing = 0;
      const pos = {
        lat: from.lat + (g.to.lat - from.lat) * t,
        lng: from.lng + (g.to.lng - from.lng) * t,
        bearing: (from.bearing + dBearing * t + 360) % 360,
      };
      g.drawn = pos;
      marker.setLngLat([pos.lng, pos.lat]).setRotation(pos.bearing);
      if (!added) {
        marker.addTo(map);
        added = true;
      }
      if (g.following && !map.isMoving()) {
        map.jumpTo({ center: [pos.lng, pos.lat], bearing: pos.bearing });
      }
    };
    g.frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(g.frame);
      marker.remove();
      g.marker = null;
      g.from = null;
      g.to = null;
      g.drawn = null;
    };
  }, [loaded, navigating]);

  useEffect(() => {
    const g = glide.current;
    if (!puckTarget) return;
    // Start the glide from wherever the puck is drawn right now.
    g.from = g.drawn;
    g.to = puckTarget;
    g.at = performance.now();
  }, [puckTarget]);

  useEffect(() => {
    const map = mapRef.current;
    glide.current.following = following;
    if (!loaded || !map || !navigating || !following || !puckTarget) return;
    // Swing back to the follow view (tilted, heading-up) when re-centring.
    const h = map.getContainer().clientHeight;
    map.easeTo({
      center: [puckTarget.lng, puckTarget.lat],
      bearing: puckTarget.bearing,
      pitch: NAV_PITCH,
      zoom: Math.max(map.getZoom(), navZoom - 1),
      padding: { top: Math.round(h * 0.42), bottom: navBottom, left: 0, right: 0 },
      duration: 700,
    });
    // Only when following is switched on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, navigating, following]);

  const navRemaining = useMemo<Feature<LineString> | null>(
    () =>
      navigation && navigation.remaining.length > 1
        ? { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: navigation.remaining } }
        : null,
    [navigation],
  );
  const navTravelled = useMemo<Feature<LineString> | null>(
    () =>
      navigation && navigation.travelled.length > 1
        ? { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: navigation.travelled } }
        : null,
    [navigation],
  );

  const cancelLongPress = () => {
    if (longPress.current) window.clearTimeout(longPress.current.timer);
    longPress.current = null;
  };

  const onTouchStart = (e: MapLayerTouchEvent) => {
    cancelLongPress();
    if (e.points.length !== 1) return;
    const { lngLat, point } = e;
    longPress.current = {
      x: point.x,
      y: point.y,
      timer: window.setTimeout(() => {
        longPress.current = null;
        onPickLocation({ lat: lngLat.lat, lng: lngLat.lng });
      }, LONG_PRESS_MS),
    };
  };

  const onTouchMove = (e: MapLayerTouchEvent) => {
    const start = longPress.current;
    if (start && Math.hypot(e.point.x - start.x, e.point.y - start.y) > LONG_PRESS_SLOP_PX) cancelLongPress();
  };

  const onContextMenu = (e: MapLayerMouseEvent) => {
    // Some phones also fire contextmenu on long-press; the touch handlers already cover that.
    const original = e.originalEvent as MouseEvent & { pointerType?: string };
    if (original.pointerType === "touch") return;
    e.preventDefault();
    onPickLocation({ lat: e.lngLat.lat, lng: e.lngLat.lng });
  };

  const onClick = (e: MapLayerMouseEvent) => {
    if (placing) onPickLocation({ lat: e.lngLat.lat, lng: e.lngLat.lng });
  };

  return (
    <div className="absolute inset-0">
      <Map
        ref={mapRef}
        initialViewState={WORLD_VIEW}
        mapStyle={resolvedTheme === "dark" ? MAP_STYLE_DARK_URL : MAP_STYLE_URL}
        style={{ width: "100%", height: "100%" }}
        onLoad={(e) => {
          // Collapse the attribution to its (i) button once the map has settled (MapLibre expands it
          // when the attribution text arrives); otherwise it covers the map's bottom edge on phones.
          // It stays one tap away, as the tile licence requires.
          const map = e.target;
          map.once("idle", () =>
            map.getContainer().querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show"),
          );
          setLoaded(true);
          setGlMap(map);
        }}
        onMoveEnd={() => setViewVersion((v) => v + 1)}
        attributionControl={{ compact: true }}
        cursor={placing ? "crosshair" : undefined}
        onClick={onClick}
        onContextMenu={onContextMenu}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={cancelLongPress}
        onTouchCancel={cancelLongPress}
        onDragStart={cancelLongPress}
      >
        <Source id="accuracy" type="geojson" data={accuracyCircles}>
          <Layer
            id="accuracy-fill"
            type="fill"
            paint={{ "fill-color": ["get", "color"], "fill-opacity": 0.12 }}
          />
          <Layer
            id="accuracy-line"
            type="line"
            paint={{ "line-color": ["get", "color"], "line-opacity": 0.4, "line-width": 1 }}
          />
        </Source>

        {navigating && navTravelled && (
          <Source id="nav-travelled" type="geojson" data={navTravelled}>
            <Layer
              id="nav-travelled-line"
              type="line"
              layout={{ "line-cap": "round", "line-join": "round" }}
              paint={{ "line-color": "#94a3b8", "line-width": 7, "line-opacity": 0.8 }}
            />
          </Source>
        )}
        {navigating && navRemaining && (
          <Source id="nav-remaining" type="geojson" data={navRemaining}>
            <Layer
              id="nav-remaining-casing"
              type="line"
              layout={{ "line-cap": "round", "line-join": "round" }}
              paint={{ "line-color": "#1e40af", "line-width": 12 }}
            />
            <Layer
              id="nav-remaining-line"
              type="line"
              layout={{ "line-cap": "round", "line-join": "round" }}
              paint={{ "line-color": "#3b82f6", "line-width": 8 }}
            />
          </Source>
        )}

        {!navigating && !routeLine && tripLines && (
          <Source id="trips" type="geojson" data={tripLines}>
            <Layer
              id="trips-casing"
              type="line"
              layout={{ "line-cap": "round", "line-join": "round" }}
              paint={{
                "line-color": "#ffffff",
                "line-width": ["case", ["==", ["get", "second"], ""], 8, 11],
                "line-offset": ["get", "offset"],
              }}
            />
            <Layer
              id="trips-line"
              type="line"
              layout={{ "line-cap": "round", "line-join": "round" }}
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
          </Source>
        )}

        {!navigating && routeLine && routeStart && (
          <>
            <Source id="route" type="geojson" data={routeLine}>
              <Layer
                id="route-casing"
                type="line"
                layout={{ "line-cap": "round", "line-join": "round" }}
                paint={{ "line-color": "#1e40af", "line-width": 10 }}
              />
              <Layer
                id="route-line"
                type="line"
                layout={{ "line-cap": "round", "line-join": "round" }}
                paint={{ "line-color": "#3b82f6", "line-width": 6 }}
              />
            </Source>
            <Source id="route-start" type="geojson" data={routeStart}>
              <Layer
                id="route-start-dot"
                type="circle"
                paint={{
                  "circle-radius": 7,
                  "circle-color": "#ffffff",
                  "circle-stroke-color": "#1e40af",
                  "circle-stroke-width": 4,
                }}
              />
            </Source>
          </>
        )}

        {pins.map(({ pin }) => (
          <Marker
            key={pin.id}
            longitude={pin.lng}
            latitude={pin.lat}
            anchor="bottom"
            onClick={(e) => {
              e.originalEvent.stopPropagation();
              setSelection({ kind: "pin", id: pin.id });
            }}
          >
            <button type="button" className="cursor-pointer" aria-label={`Pin: ${pin.title}`}>
              <PinMarker pin={pin} selected={selectedPin?.pin.id === pin.id} />
            </button>
          </Marker>
        ))}

        {groups.map((group) => {
          if (group.length > 1) {
            const lng = group.reduce((a, m) => a + m.location.lng, 0) / group.length;
            const lat = group.reduce((a, m) => a + m.location.lat, 0) / group.length;
            return (
              <Marker
                key={`cluster:${group.map((m) => m.userId).join(",")}`}
                longitude={lng}
                latitude={lat}
                anchor="center"
                style={{ zIndex: 1 }}
                onClick={(e) => {
                  e.originalEvent.stopPropagation();
                  openCluster(group);
                }}
              >
                <button
                  type="button"
                  className="cursor-pointer"
                  aria-label={`${group.map((m) => m.name).join(", ")}. Zoom in to see each person.`}
                >
                  <ClusterMarker people={group} />
                </button>
              </Marker>
            );
          }
          const person = group[0];
          return (
            <Marker
              key={person.userId}
              longitude={person.location.lng}
              latitude={person.location.lat}
              anchor="center"
              style={{ zIndex: person.sos ? 4 : person.isMe ? 2 : 1 }}
              onClick={(e) => {
                e.originalEvent.stopPropagation();
                setSelection({ kind: "member", id: person.userId });
              }}
            >
              <button
                type="button"
                className="cursor-pointer"
                aria-label={`${person.name}${person.isMe ? " (you)" : ""}${person.sos ? ", SOS" : ""}`}
              >
                <MemberMarker
                  name={person.name}
                  color={person.color}
                  isMe={person.isMe}
                  heading={person.location.heading}
                  speed={person.location.speed}
                  freshness={freshness(person.location.updatedAt, now)}
                  battery={person.battery}
                  sos={person.sos}
                  approximate={person.approximate}
                />
              </button>
            </Marker>
          );
        })}

        {selectedPerson && (
          <Popup
            longitude={selectedPerson.location.lng}
            latitude={selectedPerson.location.lat}
            anchor="top"
            offset={32}
            onClose={() => setSelection(null)}
            closeButton={false}
            maxWidth="240px"
          >
            <PersonDetails person={selectedPerson} now={now} />
          </Popup>
        )}

        {suggestions?.items.map((s, i) => (
          <Marker
            key={s.id}
            longitude={s.lng}
            latitude={s.lat}
            anchor="center"
            style={{ zIndex: 3 }}
            onClick={(e) => {
              e.originalEvent.stopPropagation();
              setSelection({ kind: "suggestion", id: s.id });
            }}
          >
            <button
              type="button"
              aria-label={`Suggested stop ${i + 1}: ${s.name}`}
              className={cn(
                "flex size-7 cursor-pointer items-center justify-center rounded-full border-2 border-white bg-violet-600 text-xs font-semibold text-white shadow-md transition-transform",
                selectedSuggestion?.id === s.id && "scale-125",
              )}
            >
              {i + 1}
            </button>
          </Marker>
        ))}

        {selectedSuggestion && (
          <Popup
            longitude={selectedSuggestion.lng}
            latitude={selectedSuggestion.lat}
            anchor="top"
            offset={18}
            onClose={() => setSelection(null)}
            closeButton={false}
            maxWidth="260px"
          >
            <div className="flex w-56 flex-col gap-1.5 text-foreground">
              <p className="text-sm leading-snug font-medium break-words">{selectedSuggestion.name}</p>
              <p className="text-xs text-muted-foreground">
                {formatDetour(selectedSuggestion.detourS)} detour
                {selectedSuggestion.detail && ` · ${selectedSuggestion.detail}`}
              </p>
              {selectedSuggestion.address && (
                <p className="text-xs text-muted-foreground">{selectedSuggestion.address}</p>
              )}
              {selectedSuggestion.openingHours && (
                <p className="text-xs text-muted-foreground">Hours: {selectedSuggestion.openingHours}</p>
              )}
              {onAddSuggestion && (
                <Button
                  size="sm"
                  className="self-start"
                  onClick={() => {
                    onAddSuggestion(selectedSuggestion);
                    setSelection(null);
                  }}
                >
                  <Plus /> Add stop
                </Button>
              )}
            </div>
          </Popup>
        )}

        {selectedPin && (
          <Popup
            longitude={selectedPin.pin.lng}
            latitude={selectedPin.pin.lat}
            anchor="top"
            offset={8}
            onClose={() => setSelection(null)}
            closeButton={false}
            maxWidth="260px"
          >
            <PinDetails
              pin={selectedPin.pin}
              authorName={selectedPin.authorName}
              isMine={selectedPin.isMine}
              canDelete={selectedPin.canDelete}
              onTheWay={selectedPin.onTheWay}
              reactions={selectedPin.reactions}
              onReact={onReact ? (emoji, on) => onReact(selectedPin.pin, emoji, on) : undefined}
              now={now}
              onEdit={() => onEditPin(selectedPin.pin)}
              onDelete={() => onDeletePin(selectedPin.pin)}
              onDirections={() => {
                onDirections(selectedPin.pin);
                setSelection(null);
              }}
            />
          </Popup>
        )}
      </Map>

      <div
        className={cn(
          "absolute right-3 flex flex-col items-end gap-2.5 transition-[bottom,opacity] duration-300",
          navigating && "pointer-events-none opacity-0",
        )}
        style={{ bottom: "calc(var(--map-bottom, 0px) + 0.75rem)" }}
      >
        {rotated && !navigating && (
          <MapFab
            label="Point north"
            onClick={() => mapRef.current?.easeTo({ bearing: 0, pitch: 0, duration: 500 })}
          >
            <Compass className="size-5 text-red-500" />
          </MapFab>
        )}
        <div className="map-glass hidden flex-col overflow-hidden rounded-full md:flex">
          <button
            type="button"
            className="flex size-11 items-center justify-center hover:bg-muted"
            onClick={() => mapRef.current?.zoomIn()}
            aria-label="Zoom in"
            title="Zoom in"
          >
            <Plus className="size-5" />
          </button>
          <span className="mx-2.5 h-px bg-border" />
          <button
            type="button"
            className="flex size-11 items-center justify-center hover:bg-muted"
            onClick={() => mapRef.current?.zoomOut()}
            aria-label="Zoom out"
            title="Zoom out"
          >
            <Minus className="size-5" />
          </button>
        </div>
        {points.length > 1 && (
          <MapFab label="Show everyone and all pins" onClick={() => showEveryone()}>
            <Users className="size-5" />
          </MapFab>
        )}
        {me && (
          <MapFab
            label="Center on me"
            onClick={() => {
              mapRef.current?.flyTo({
                center: [me.location.lng, me.location.lat],
                zoom: Math.max(mapRef.current.getZoom(), CLOSE_ZOOM),
              });
            }}
          >
            <LocateFixed className="size-5 text-primary" />
          </MapFab>
        )}
      </div>
    </div>
  );
}

function PersonDetails({ person, now }: { person: MapPerson; now: number }) {
  const { location } = person;
  const kmh = location.speed !== null && location.speed >= 1 ? Math.round(location.speed * 3.6) : null;
  return (
    <div className="flex flex-col gap-0.5 text-foreground">
      <p className="text-sm font-medium">
        {person.name}
        {person.isMe && <span className="font-normal text-muted-foreground"> (you)</span>}
      </p>
      <p className="text-xs text-muted-foreground">
        Updated {formatAgo(location.updatedAt, now)}
        {location.accuracy !== null && ` · ${formatAccuracy(location.accuracy)}`}
        {kmh !== null && ` · ${kmh} km/h`}
      </p>
    </div>
  );
}

function MapFab({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="map-glass flex size-11 items-center justify-center rounded-full text-foreground transition-transform hover:bg-muted active:scale-95"
    >
      {children}
    </button>
  );
}
