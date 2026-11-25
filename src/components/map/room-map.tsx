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
import { LocateFixed, Users } from "lucide-react";
import { getVersion, setWorkerUrl } from "maplibre-gl";
import { useEffect, useMemo, useRef, useState } from "react";
import type { FeatureCollection, Polygon } from "geojson";
import { Button } from "@/components/ui/button";
import { circleRing } from "@/lib/geo/distance";
import { formatAccuracy, formatAgo, freshness } from "@/lib/geo/freshness";
import type { MemberLocation } from "@/lib/locations";
import { MAP_STYLE_URL } from "@/lib/map-style";
import type { Pin } from "@/lib/pins";
import { PinDetails } from "@/components/pins/pin-details";
import { PinMarker } from "@/components/pins/pin-marker";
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

type Selection = { kind: "member" | "pin"; id: string };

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

export default function RoomMap({ people, pins, now, focus, placing, onPickLocation, onEditPin, onDeletePin }: Props) {
  const mapRef = useRef<MapRef>(null);
  const [loaded, setLoaded] = useState(false);
  const [selection, setSelection] = useState<Selection | null>(null);
  const fitted = useRef(false);
  const longPress = useRef<{ timer: number; x: number; y: number } | null>(null);

  const selectedPerson = selection?.kind === "member" ? people.find((p) => p.userId === selection.id) : undefined;
  const selectedPin = selection?.kind === "pin" ? pins.find((p) => p.pin.id === selection.id) : undefined;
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

  // Fly to a member or pin picked from the list.
  useEffect(() => {
    if (!loaded || !focus) return;
    const target =
      focus.kind === "member"
        ? people.find((p) => p.userId === focus.id)?.location
        : pins.find((p) => p.pin.id === focus.id)?.pin;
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
        onLoad={() => setLoaded(true)}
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
          <Layer id="accuracy-fill" type="fill" paint={{ "fill-color": ["get", "color"], "fill-opacity": 0.12 }} />
          <Layer
            id="accuracy-line"
            type="line"
            paint={{ "line-color": ["get", "color"], "line-opacity": 0.4, "line-width": 1 }}
          />
        </Source>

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
            <button type="button" className="cursor-pointer" aria-label={`${person.name}${person.isMe ? " (you)" : ""}`}>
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
