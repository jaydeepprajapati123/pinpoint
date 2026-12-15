"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { friendlyError } from "@pinpoint/core/errors";
import { currentMeetup, decideMeetup, endMeetup, meetupWinner } from "@pinpoint/core/meet/meetup";
import type { Pin } from "@pinpoint/core/pins";
import type { Notify } from "@pinpoint/core/notify";
import { vote, withdrawVote, type Poll } from "@pinpoint/core/polls";

/** Once everyone has voted, leave this long to change your mind before the vote ends by itself. */
const DECIDE_AFTER_MS = 3_000;

/**
 * The room's meetup: while it's being voted on (`voting`), and once a place is chosen (`place`).
 * Opens the popup for everyone who hasn't voted yet when a new vote starts.
 */
export function useMeetup({
  roomId,
  roomOwnerId,
  polls,
  pins,
  memberIds,
  online,
  currentUserId,
  now,
  onChanged,
  notify,
}: {
  roomId: string;
  roomOwnerId: string;
  polls: Poll[];
  pins: Pin[];
  memberIds: string[];
  online: ReadonlySet<string>;
  currentUserId: string;
  now: number;
  /** Your own change went through: reload polls now rather than waiting for the broadcast. */
  onChanged: () => void;
  notify: Notify;
}) {
  const meetup = currentMeetup(polls, now);
  const pinIds = useMemo(() => new Set(pins.map((p) => p.id)), [pins]);
  const voting = meetup && !meetup.is_closed ? meetup : null;
  const winnerId = meetup?.is_closed ? meetupWinner(meetup, pinIds) : null;
  const place = winnerId ? (pins.find((p) => p.id === winnerId) ?? null) : null;
  const canManage = meetup !== null && (meetup.owner_id === currentUserId || roomOwnerId === currentUserId);

  // Pop up once per vote, unless you already voted (e.g. after reloading the page).
  const [seenId, setSeenId] = useState<string | null>(null);
  const [popupOpen, setPopupOpen] = useState(false);
  if (voting && voting.id !== seenId) {
    setSeenId(voting.id);
    setPopupOpen(!voting.votes.some((v) => v.user_id === currentUserId));
  }

  const [busy, setBusy] = useState<string | null>(null);
  const run = useCallback(
    async (what: string, action: () => Promise<void>) => {
      setBusy(what);
      try {
        await action();
      } catch (err) {
        notify(friendlyError(err), "error");
      } finally {
        setBusy(null);
        onChanged();
      }
    },
    [onChanged, notify],
  );

  const decide = useCallback(
    (poll: Poll) => run("decide", () => decideMeetup(roomId, poll, pinIds)),
    [run, roomId, pinIds],
  );
  const toggleVote = (pinId: string) => {
    if (!voting) return;
    const mine = voting.votes.some((v) => v.user_id === currentUserId && v.pin_id === pinId);
    void run(pinId, () => (mine ? withdrawVote(voting.id, currentUserId) : vote(voting.id, currentUserId, pinId)));
  };
  const end = () => {
    if (meetup) void run("end", () => endMeetup(meetup));
  };

  // Everyone voted: the vote ends by itself. One client does it: whoever asked, else the room owner.
  const everyoneVoted = voting !== null && memberIds.every((id) => voting.votes.some((v) => v.user_id === id));
  const closerId = voting && (online.has(voting.owner_id) ? voting.owner_id : roomOwnerId);
  const closing = everyoneVoted && closerId === currentUserId ? voting : null;
  const decideRef = useRef(decide);
  useEffect(() => {
    decideRef.current = decide;
  });
  useEffect(() => {
    if (!closing) return;
    const timer = setTimeout(() => void decideRef.current(closing), DECIDE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [closing]);

  // Tell everyone who was around for the vote how it ended.
  const votingId = voting?.id ?? null;
  const watched = useRef<string | null>(null);
  const decidedId = meetup?.is_closed ? meetup.id : null;
  const placeTitle = place?.title ?? null;
  useEffect(() => {
    if (votingId) watched.current = votingId;
    else if (decidedId && placeTitle && watched.current === decidedId) {
      watched.current = null;
      notify(`You're meeting at ${placeTitle}`, "success", "Everyone's way there is on the map.");
    }
  }, [votingId, decidedId, placeTitle, notify]);

  return {
    voting,
    everyoneVoted,
    /** The chosen place, once the vote has ended. */
    place,
    canManage,
    popupOpen: popupOpen && voting !== null,
    setPopupOpen,
    busy,
    toggleVote,
    decide: () => {
      if (voting) void decide(voting);
    },
    end,
  };
}
