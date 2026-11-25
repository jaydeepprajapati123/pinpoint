import type { PinIcon } from "@/lib/supabase/database.types";

export const STOP_CATEGORIES = [
  "food",
  "coffee",
  "fuel",
  "ev",
  "hotel",
  "restroom",
  "atm",
  "pharmacy",
] as const;
export type StopCategory = (typeof STOP_CATEGORIES)[number];

type CategoryMeta = {
  label: string;
  /** Pin icon used when a suggestion is added as a stop. */
  pinIcon: PinIcon;
  /** OpenStreetMap tag filters (Overpass syntax); a place matching any of them qualifies. */
  osm: string[];
  /** Name for places without one; null means unnamed places are skipped. */
  unnamed: string | null;
  /** Nominatim search term and the OSM "category/type" pairs that count as a match. */
  nominatim: { q: string; types: string[] };
};

export const STOP_CATEGORY_META: Record<StopCategory, CategoryMeta> = {
  food: {
    label: "Food",
    pinIcon: "food",
    osm: ['["amenity"~"^(restaurant|fast_food|food_court)$"]'],
    unnamed: null,
    nominatim: { q: "restaurant", types: ["amenity/restaurant", "amenity/fast_food", "amenity/food_court"] },
  },
  coffee: {
    label: "Coffee",
    pinIcon: "coffee",
    osm: ['["amenity"="cafe"]'],
    unnamed: null,
    nominatim: { q: "cafe", types: ["amenity/cafe"] },
  },
  fuel: {
    label: "Fuel",
    pinIcon: "fuel",
    osm: ['["amenity"="fuel"]'],
    unnamed: "Fuel station",
    nominatim: { q: "fuel", types: ["amenity/fuel"] },
  },
  ev: {
    label: "EV charging",
    pinIcon: "fuel",
    osm: ['["amenity"="charging_station"]'],
    unnamed: "EV charger",
    nominatim: { q: "charging station", types: ["amenity/charging_station"] },
  },
  hotel: {
    label: "Hotel",
    pinIcon: "hotel",
    osm: ['["tourism"~"^(hotel|motel|guest_house|hostel)$"]'],
    unnamed: null,
    nominatim: {
      q: "hotel",
      types: ["tourism/hotel", "tourism/motel", "tourism/guest_house", "tourism/hostel"],
    },
  },
  restroom: {
    label: "Restroom",
    pinIcon: "pin",
    osm: ['["amenity"="toilets"]'],
    unnamed: "Public toilet",
    nominatim: { q: "toilets", types: ["amenity/toilets"] },
  },
  atm: {
    label: "ATM",
    pinIcon: "pin",
    osm: ['["amenity"="atm"]', '["amenity"="bank"]["atm"="yes"]'],
    unnamed: "ATM",
    nominatim: { q: "atm", types: ["amenity/atm", "amenity/bank"] },
  },
  pharmacy: {
    label: "Pharmacy",
    pinIcon: "alert",
    osm: ['["amenity"="pharmacy"]'],
    unnamed: null,
    nominatim: { q: "pharmacy", types: ["amenity/pharmacy"] },
  },
};
