"use client";

import dynamic from "next/dynamic";

/** MapLibre needs `window` and WebGL, so the map only ever renders in the browser. */
export const RoomMap = dynamic(() => import("./room-map"), {
  ssr: false,
  loading: () => <div className="absolute inset-0 animate-pulse bg-muted" aria-label="Loading map" />,
});

export type { MapFocus, MapPerson, MapPin } from "./room-map";
