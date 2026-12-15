import { formatDistance, formatDuration } from "@pinpoint/core/directions";
import { distanceMeters, type LatLng } from "@pinpoint/core/geo/distance";
import type { RoomTrip, TripPerson } from "@pinpoint/core/use-meetup-trips";

type NameOf = (userId: string) => string;

/** "1.2 km from you · farthest: Bob, 3.4 km", as the crow flies. Null when nobody is on the map. */
export function howFarText(place: LatLng, people: TripPerson[], userId: string, nameOf: NameOf): string | null {
  const distances = people
    .map((p) => ({ userId: p.userId, m: distanceMeters(p, place) }))
    .sort((a, b) => b.m - a.m);
  const mine = distances.find((d) => d.userId === userId);
  const farthest = distances.at(0);
  const parts = [
    mine && `${formatDistance(mine.m)} from you`,
    farthest && farthest !== mine && `farthest: ${nameOf(farthest.userId)}, ${formatDistance(farthest.m)}`,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : null;
}

/** "Alice sets off first and meets you after 3 min." */
export function togetherText(trip: RoomTrip, userId: string, nameOf: NameOf): string {
  const [first, ...rest] = trip.userIds;
  let elapsedS = 0;
  const joins = rest.map((id, i) => {
    elapsedS += trip.legs[i]?.durationS ?? 0;
    const after = elapsedS < 30 ? "right away" : `after ${formatDuration(elapsedS)}`;
    return `${id === userId ? "you" : nameOf(id)} ${after}`;
  });
  const start = first === userId ? "You set off first and meet" : `${nameOf(first)} sets off first and meets`;
  return `${start} ${joins.join(", then ")}.`;
}
