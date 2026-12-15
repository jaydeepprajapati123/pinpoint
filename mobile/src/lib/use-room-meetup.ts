import type { Notify } from "@pinpoint/core/notify";
import type { Room } from "@pinpoint/core/database.types";
import type { TravelMode } from "@pinpoint/core/routing/types";
import { useMeetup } from "@pinpoint/core/use-meetup";
import { useMeetupTrips, type TripPerson } from "@pinpoint/core/use-meetup-trips";
import type { RoomLive } from "@pinpoint/core/use-room-channel";
import { useMemo, useState } from "react";
import type { MapTrips } from "@/components/route-layers";

/** The room's meetup: the vote on where to go, then everyone's way to the chosen place. */
export function useRoomMeetup({
  room,
  userId,
  live,
  memberIds,
  people,
  colorOf,
  hidden,
  now,
  notify,
}: {
  room: Room;
  userId: string;
  live: RoomLive;
  memberIds: string[];
  /** Everyone on the map. */
  people: TripPerson[];
  colorOf: (userId: string) => string;
  /** True while the map shows a route of your own instead. */
  hidden: boolean;
  now: number;
  notify: Notify;
}) {
  const vote = useMeetup({
    roomId: room.id,
    roomOwnerId: room.owner_id,
    polls: live.polls,
    pins: live.pins,
    memberIds,
    online: live.online,
    currentUserId: userId,
    now,
    onChanged: live.reloadPolls,
    notify,
  });
  const [mode, setMode] = useState<TravelMode>("car");
  const [showPaths, setShowPaths] = useState(true);
  const trips = useMeetupTrips(showPaths && !hidden ? vote.place : null, people, mode);

  const { trips: list, key } = trips;
  const mapTrips = useMemo<MapTrips | null>(
    () =>
      list && key
        ? {
            lines: list.map((t) => ({ coordinates: t.coordinates, colors: t.userIds.map(colorOf) })),
            frameKey: key,
          }
        : null,
    [list, key, colorOf],
  );

  return { vote, trips, mapTrips, mode, setMode, showPaths, setShowPaths };
}

export type RoomMeetup = ReturnType<typeof useRoomMeetup>;
