import { createPin, PIN_MESSAGE_MAX, PIN_TITLE_MAX, type Pin } from "@pinpoint/core/pins";
import { STOP_CATEGORY_META, type StopCategory } from "./categories";
import type { StopSuggestion } from "./types";

/** Saves a suggested stop as a pin, seen by the same people as the destination. */
export function createStopPin(
  roomId: string,
  stop: StopSuggestion,
  category: StopCategory,
  destinationTitle: string,
  visibility: Pin["visibility"],
): Promise<Pin> {
  return createPin(
    roomId,
    { lat: stop.lat, lng: stop.lng },
    {
      title: stop.name.slice(0, PIN_TITLE_MAX),
      message: `Stop on the way to ${destinationTitle}`.slice(0, PIN_MESSAGE_MAX),
      icon: STOP_CATEGORY_META[category].pinIcon,
      color: "#a855f7",
      visibility,
    },
  );
}
