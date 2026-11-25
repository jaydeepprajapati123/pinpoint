"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import {
  Layer,
  Map,
  Marker,
  NavigationControl,
  Popup,
  Source,
  type MapLayerMouseEvent,
  type MapLayerTouchEvent,
  type MapRef,
} from "@vis.gl/react-maplibre";
import { LocateFixed, Plus, Users } from "lucide-react";
import { getVersion, setWorkerUrl } from "maplibre-gl";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Feature, FeatureCollection, LineString, Point, Polygon } from "geojson";
import { Button } from "@/components/ui/button";
import { circleRing } from "@/lib/geo/distance";
import { formatAccuracy, formatAgo, freshness } from "@/lib/geo/freshness";
import type { MemberLocation } from "@/lib/locations";
import { MAP_STYLE_URL } from "@/lib/map-style";
import type { Pin } from "@/lib/pins";
import { PinDetails } from "@/components/pins/pin-details";
import { PinMarker } from "@/components/pins/pin-marker";
import { formatDetour } from "@/lib/stops/client";
import type { StopSuggestion } from "@/lib/stops/types";
import { cn } from "@/lib/utils";
import { MemberMarker } from "./member-marker";

export type MapPerson = {
  userId: string;
  name: string;
  color: string;
  isMe: boolean;
  location: MemberLocation;
};

export type MapPin = {
  pin: Pin;
  authorName: string;
  isMine: boolean;
  /** Creator, or the room owner for shared pins. */
  canDelete: boolean;
};

type Selection = { kind: "member" | "pin" | "suggestion"; id: string };

/** Fly to a member or pin and open its popup; `nonce` lets the same thing be focused twice. */
export type MapFocus = (Selection & { nonce: number }) | null;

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
  /** Route to draw; the map re-frames whenever `nonce` changes. */
  route: { coordinates: [number, number][]; nonce: number } | null;
  /** Suggested stops to show; the map frames them whenever `nonce` changes. */
  suggestions: { items: StopSuggestion[]; target: { lat: number; lng: number }; nonce: number } | null;
  /** Null when no more stops can be added. */
  onAddSuggestion: ((suggestion: StopSuggestion) => void) | null;
};

const LONG_PRESS_MS = 550;
/** A finger that drifts further than this (px) is panning, not long-pressing. */
const LONG_PRESS_SLOP_PX = 10;

// Served from /public/vendor (copied by scripts/copy-maplibre-worker.mjs); the version busts caches on upgrade.
setWorkerUrl(`/vendor/maplibre-gl-worker.mjs?v=${getVersion()}`);

const WORLD_VIEW = { longitude: 10, latitude: 25, zoom: 1.2 };
// Extra room on the right and bottom for the map buttons.
const FIT_PADDING = { top: 56, left: 56, right: 72, bottom: 104 };
const CLOSE_ZOOM = 15;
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
  route,
  suggestions,
  onAddSuggestion,
}: Props) {
  const mapRef = useRef<MapRef>(null);
  const [loaded, setLoaded] = useState(false);
  const [selection, setSelection] = useState<Selection | null>(null);
  const fitted = useRef(false);
  const longPress = useRef<{ timer: number; x: number; y: number } | null>(null);

  const selectedPerson =
    selection?.kind === "member" ? people.find((p) => p.userId === selection.id) : undefined;
  const selectedPin = selection?.kind === "pin" ? pins.find((p) => p.pin.id === selection.id) : undefined;
  const selectedSuggestion =
    selection?.kind === "suggestion" ? suggestions?.items.find((s) => s.id === selection.id) : undefined;
  const me = people.find((p) => p.isMe) ?? null;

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
    if (!loaded || !map || !route) return;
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
        mapStyle={MAP_STYLE_URL}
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
        }}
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
        <NavigationControl position="top-right" />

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

        {routeLine && routeStart && (
          <>
            <Source id="route" type="geojson" data={routeLine}>
              <Layer
                id="route-casing"
                type="line"
                layout={{ "line-cap": "round", "line-join": "round" }}
                paint={{ "line-color": "#ffffff", "line-width": 9 }}
              />
              <Layer
                id="route-line"
                type="line"
                layout={{ "line-cap": "round", "line-join": "round" }}
                paint={{ "line-color": "#2563eb", "line-width": 5 }}
              />
            </Source>
            <Source id="route-start" type="geojson" data={routeStart}>
              <Layer
                id="route-start-dot"
                type="circle"
                paint={{
                  "circle-radius": 6,
                  "circle-color": "#2563eb",
                  "circle-stroke-color": "#ffffff",
                  "circle-stroke-width": 3,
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

        {people.map((person) => (
          <Marker
            key={person.userId}
            longitude={person.location.lng}
            latitude={person.location.lat}
            anchor="center"
            style={{ zIndex: person.isMe ? 2 : 1 }}
            onClick={(e) => {
              e.originalEvent.stopPropagation();
              setSelection({ kind: "member", id: person.userId });
            }}
          >
            <button
              type="button"
              className="cursor-pointer"
              aria-label={`${person.name}${person.isMe ? " (you)" : ""}`}
            >
              <MemberMarker
                name={person.name}
                color={person.color}
                isMe={person.isMe}
                heading={person.location.heading}
                speed={person.location.speed}
                freshness={freshness(person.location.updatedAt, now)}
              />
            </button>
          </Marker>
        ))}

        {selectedPerson && (
          <Popup
            longitude={selectedPerson.location.lng}
            latitude={selectedPerson.location.lat}
            anchor="top"
            offset={24}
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

      <div className="absolute right-2.5 bottom-8 flex flex-col gap-2">
        {me && (
          <Button
            variant="secondary"
            size="icon"
            className="shadow-md"
            onClick={() => {
              mapRef.current?.flyTo({
                center: [me.location.lng, me.location.lat],
                zoom: Math.max(mapRef.current.getZoom(), CLOSE_ZOOM),
              });
            }}
            aria-label="Center on me"
            title="Center on me"
          >
            <LocateFixed />
          </Button>
        )}
        {points.length > 1 && (
          <Button
            variant="secondary"
            size="icon"
            className="shadow-md"
            onClick={() => showEveryone()}
            aria-label="Show everyone and all pins"
            title="Show everyone and all pins"
          >
            <Users />
          </Button>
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
