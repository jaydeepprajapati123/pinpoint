import type { CameraRef } from "@maplibre/maplibre-react-native";
import type { LatLng } from "@pinpoint/core/geo/distance";
import { useEffect, useEffectEvent, useRef, type RefObject } from "react";
import { frameOf, type Line } from "./bounds";

/** Turn-by-turn navigation, as the map draws it. */
export type MapNavigation = {
  /** Where you are, and which way you're going; null until the first position. */
  puck: (LatLng & { bearing: number }) | null;
  /** The camera moves along with you. */
  following: boolean;
  travelled: Line;
  ahead: Line;
  zoom: number;
  /** Changes when you ask to see the rest of the route. */
  overviewNonce: number;
  /** Height covered by the panel at the bottom. */
  footerHeight: number;
};

const PITCH = 55;
/** How far down the screen the visible part of the map starts, so you can see further ahead than behind. */
const LOOK_AHEAD = 0.42;
/** Room for the next turn's panel when showing the rest of the route. */
const BANNER_HEIGHT = 150;
/** Near the end, still show this much of the surroundings (m). */
const REST_MIN_M = 300;
/** Phones report a new position about this often (ms); moving for exactly as long looks continuous. */
const FIX_EVERY_MS = 1_000;
const JOIN_MS = 900;

/** Distance from the top of the map to where you are while the camera follows you. */
export const followedAt = (mapHeight: number, footerHeight: number) =>
  (mapHeight * LOOK_AHEAD + mapHeight - footerHeight) / 2;

/** Moves the camera along with you, and to the rest of the route when you ask for it. */
export function useNavigationCamera(
  camera: RefObject<CameraRef | null>,
  navigation: MapNavigation | null,
  map: { height: number; top: number },
) {
  const puck = navigation?.following ? navigation.puck : null;
  const { zoom = 0, overviewNonce = 0, footerHeight = 0 } = navigation ?? {};
  /** The camera is already where you are, so it only has to keep up. */
  const joined = useRef(false);

  useEffect(() => {
    if (!puck || map.height === 0) {
      joined.current = false;
      return;
    }
    camera.current?.easeTo({
      center: [puck.lng, puck.lat],
      bearing: puck.bearing,
      pitch: PITCH,
      zoom,
      padding: { top: map.height * LOOK_AHEAD, bottom: footerHeight, left: 0, right: 0 },
      duration: joined.current ? FIX_EVERY_MS : JOIN_MS,
      easing: joined.current ? "linear" : "ease",
    });
    joined.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `puck` is a new object on every render.
  }, [camera, puck?.lat, puck?.lng, puck?.bearing, zoom, footerHeight, map.height]);

  const showRest = useEffectEvent(() => {
    if (!navigation || navigation.ahead.length < 2) return;
    camera.current?.fitBounds(frameOf(navigation.ahead, REST_MIN_M), {
      bearing: 0,
      pitch: 0,
      padding: { top: map.top + BANNER_HEIGHT, bottom: footerHeight + 48, left: 48, right: 48 },
      duration: 900,
    });
  });
  useEffect(() => {
    if (overviewNonce > 0) showRest();
  }, [overviewNonce]);
}
