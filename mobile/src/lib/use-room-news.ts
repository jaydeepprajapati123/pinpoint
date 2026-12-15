import { messagesSince } from "@pinpoint/core/chat";
import { isMeetup } from "@pinpoint/core/meet/meetup";
import type { FencePerson } from "@pinpoint/core/geo/geofence";
import { useArrivalAlerts } from "@pinpoint/core/use-arrival-alerts";
import type { RoomLive } from "@pinpoint/core/use-room-channel";
import { useEffect, useRef, useState } from "react";
import type { Notify } from "./use-notice";

const PREVIEW_LENGTH = 80;

/**
 * Announces what others do while you're in the room (messages, polls, arriving at pins) and counts
 * the messages you haven't read.
 */
export function useRoomNews({
  live,
  people,
  userId,
  nameOf,
  chatOpen,
  openChat,
  navigating,
  notify,
}: {
  live: RoomLive;
  /** Other members with a current position. */
  people: FencePerson[];
  userId: string;
  nameOf: (userId: string) => string;
  chatOpen: boolean;
  openChat: () => void;
  /** Meetup votes open by themselves, but not now. */
  navigating: boolean;
  notify: Notify;
}): { unread: number } {
  const { messages, messagesLoaded, polls, pollsLoaded, pins } = live;
  const newest = messages.at(-1)?.created_at ?? "";

  // What was there when you opened the room counts as read.
  const [readAt, setReadAt] = useState<string | null>(null);
  if (messagesLoaded && readAt !== newest && (readAt === null || chatOpen)) setReadAt(newest);
  const unread = readAt === null || chatOpen ? 0 : messagesSince(messages, readAt, userId).length;

  const announcedAt = useRef<string | null>(null);
  useEffect(() => {
    if (!messagesLoaded) return;
    const since = announcedAt.current;
    if (since === null || newest > since) announcedAt.current = newest;
    if (since === null || chatOpen) return;
    const fresh = messagesSince(messages, since, userId);
    if (fresh.length === 0) return;
    const { user_id, body } = fresh[fresh.length - 1];
    const preview = body.length > PREVIEW_LENGTH ? `${body.slice(0, PREVIEW_LENGTH)}…` : body;
    notify(fresh.length > 1 ? `${fresh.length} new messages` : `${nameOf(user_id)}: ${preview}`, {
      label: "Open",
      onPress: openChat,
    });
  }, [messages, messagesLoaded, newest, chatOpen, userId, nameOf, openChat, notify]);

  const knownPolls = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!pollsLoaded) return;
    const known = knownPolls.current;
    knownPolls.current = new Set([...(known ?? []), ...polls.map((p) => p.id)]);
    if (!known) return;
    const started = polls.find((p) => !known.has(p.id) && p.owner_id !== userId);
    if (!started) return;
    const name = nameOf(started.owner_id);
    if (!isMeetup(started)) notify(`${name} started a poll: ${started.question}`);
    else if (navigating) notify(`${name} asked where to meet up. You can vote after navigating.`);
  }, [polls, pollsLoaded, userId, nameOf, navigating, notify]);

  useArrivalAlerts({
    people,
    pins,
    nameOf,
    titleOf: (pinId) => pins.find((p) => p.id === pinId)?.title ?? "a pin",
    onAlert: (message) => notify(message),
  });

  return { unread };
}
