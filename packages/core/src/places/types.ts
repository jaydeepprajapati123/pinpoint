import type { LatLng } from "@pinpoint/core/geo/distance";
import type { StopCategory } from "@pinpoint/core/stops/categories";

export type Place = {
  /** Provider-scoped id, e.g. "osm:node/123". */
  id: string;
  name: string;
  lat: number;
  lng: number;
  address: string | null;
  /** Raw opening-hours text, e.g. "Mo-Su 08:00-22:00". */
  openingHours: string | null;
  /** Short extra info, e.g. cuisine. */
  detail: string | null;
  website: string | null;
};

export type PlaceSearch = {
  category: StopCategory;
  /** Search within `radiusM` of this line. */
  line: LatLng[];
  radiusM: number;
  limit: number;
};

/** Swap in Google Places, Geoapify, etc. behind this interface. */
export interface PlacesProvider {
  readonly name: string;
  search(query: PlaceSearch, signal: AbortSignal): Promise<Place[]>;
}
