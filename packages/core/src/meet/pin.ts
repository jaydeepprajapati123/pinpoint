import { createPin, PIN_TITLE_MAX, type Pin } from "@pinpoint/core/pins";
import type { MeetCategory, MeetPlace } from "./meet";

/** Pins a suggested meeting point for the whole room. */
export function createMeetingPin(roomId: string, place: MeetPlace, category: MeetCategory): Promise<Pin> {
  return createPin(
    roomId,
    { lat: place.lat, lng: place.lng },
    {
      title: place.name.slice(0, PIN_TITLE_MAX),
      message: "Meeting point: about the same distance for everyone.",
      icon: category === "coffee" ? "coffee" : "food",
      color: "#14b8a6",
      visibility: "room",
    },
  );
}
