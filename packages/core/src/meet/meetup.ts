import type { MeetCategory, MeetPlace } from "@pinpoint/core/meet/meet";
import { createPin, deletePin, PIN_MESSAGE_MAX, PIN_TITLE_MAX, type Pin } from "@pinpoint/core/pins";
import {
  createPoll,
  deletePoll,
  fetchPolls,
  POLL_MIN_OPTIONS,
  setPollClosed,
  tallyPoll,
  type Poll,
} from "@pinpoint/core/polls";
import { toServerTime } from "@pinpoint/core/server-clock";

/**
 * A meetup vote is a pin poll with this exact question: the suggested places are shared pins and the
 * room votes on them. Polls can't be edited, so the question is a stable marker, and everything polls
 * already guarantee (one vote each, live updates, who may close it) applies without new tables.
 */
export const MEETUP_QUESTION = "Where shall we meet up?";

/** How many suggestions the room votes on. */
export const MEETUP_PLACES = 4;

/** An older vote or plan is over; don't bring it up again. */
export const MEETUP_MAX_AGE_MS = 12 * 60 * 60_000;

export const isMeetup = (poll: Poll): boolean => poll.question === MEETUP_QUESTION;

/** The room's latest meetup, still being voted on or already decided (`is_closed`). */
export function currentMeetup(polls: Poll[], now: number): Poll | null {
  const latest = polls
    .filter(isMeetup)
    .reduce<Poll | null>((a, b) => (a && Date.parse(a.created_at) >= Date.parse(b.created_at) ? a : b), null);
  return latest && toServerTime(now) - Date.parse(latest.created_at) < MEETUP_MAX_AGE_MS ? latest : null;
}

/** The place with the most votes; a tie goes to the better-ranked suggestion. Null without votes. */
export function meetupWinner(poll: Poll, visiblePinIds: ReadonlySet<string>): string | null {
  return tallyPoll(poll, "", visiblePinIds).find((o) => o.leading)?.pinId ?? null;
}

/** Suggests these places to the room: pins them for everyone and opens the vote. Returns the pins. */
export async function startMeetup(roomId: string, places: MeetPlace[], category: MeetCategory): Promise<Pin[]> {
  const results = await Promise.allSettled(
    places.slice(0, MEETUP_PLACES).map((place) =>
      createPin(
        roomId,
        { lat: place.lat, lng: place.lng },
        {
          title: place.name.slice(0, PIN_TITLE_MAX),
          message: [place.detail, place.address].filter(Boolean).join(" · ").slice(0, PIN_MESSAGE_MAX),
          icon: category === "coffee" ? "coffee" : "food",
          color: "#14b8a6",
          visibility: "room",
        },
      ),
    ),
  );
  const pins = results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
  try {
    const failed = results.find((r) => r.status === "rejected");
    if (pins.length < POLL_MIN_OPTIONS && failed) throw failed.reason;
    await createPoll(roomId, MEETUP_QUESTION, pins.map((p) => p.id));
  } catch (err) {
    // No vote, so don't leave its pins behind.
    await removePins(pins.map((p) => p.id));
    throw err;
  }
  return pins;
}

/** Ends the vote and removes the places that lost. For whoever started it, or the room owner. */
export async function decideMeetup(roomId: string, poll: Poll, pinIds: ReadonlySet<string>): Promise<void> {
  await setPollClosed(poll.id, true);
  // Count again now that no more votes can come in.
  const final = (await fetchPolls(roomId)).find((p) => p.id === poll.id);
  const winner = final && meetupWinner(final, pinIds);
  if (winner) await removePins(poll.pin_ids.filter((id) => id !== winner));
}

/** Calls off a vote (its pins go too), or ends a decided meetup (the chosen place stays pinned). */
export async function endMeetup(poll: Poll): Promise<void> {
  await deletePoll(poll.id);
  if (!poll.is_closed) await removePins(poll.pin_ids);
}

/** Best effort: a leftover pin is harmless and can be deleted by hand. */
async function removePins(ids: string[]): Promise<void> {
  await Promise.allSettled(ids.map((id) => deletePin(id)));
}
