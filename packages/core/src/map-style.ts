/**
 * MapLibre style URL. Defaults to OpenFreeMap (free, no API key). Set NEXT_PUBLIC_MAP_STYLE_URL to
 * use another provider, e.g. MapTiler: https://api.maptiler.com/maps/streets-v2/style.json?key=...
 */
export const MAP_STYLE_URL =
  process.env.NEXT_PUBLIC_MAP_STYLE_URL || "https://tiles.openfreemap.org/styles/liberty";

/** Used in dark mode. Set NEXT_PUBLIC_MAP_STYLE_DARK_URL alongside a custom light style. */
export const MAP_STYLE_DARK_URL =
  process.env.NEXT_PUBLIC_MAP_STYLE_DARK_URL ||
  (process.env.NEXT_PUBLIC_MAP_STYLE_URL ? MAP_STYLE_URL : "https://tiles.openfreemap.org/styles/dark");
