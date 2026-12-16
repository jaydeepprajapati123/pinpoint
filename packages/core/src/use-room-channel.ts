"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import {
  fetchMessages,
  mergeMessages,
  messageRemovedSchema,
  messageRowSchema,
  type ChatMessage,
} from "@pinpoint/core/chat";
import type { EtaShare } from "@pinpoint/core/eta";
import { fetchPolls, pollChangedSchema, type Poll } from "@pinpoint/core/polls";
import { fetchReactions, reactionKey, reactionSchema, type Reaction } from "@pinpoint/core/reactions";
import { parsePresence, shiftTimes, type PresenceExtras, type SosAlert } from "@pinpoint/core/presence";
import { friendlyError, isNotSetUp } from "@pinpoint/core/errors";
import {
  fetchLocations,
  locationRemovedSchema,
  locationRowSchema,
  newer,
  roomChannelTopic,
  type MemberLocation,
} from "@pinpoint/core/locations";
import { fetchPins, newerPin, pinRemovedSchema, pinRowSchema, type Pin } from "@pinpoint/core/pins";
import { getSupabase } from "@pinpoint/core/platform";
import { openChannel } from "@pinpoint/core/realtime";
import { getServerClockOffset, subscribeServerClock } from "@pinpoint/core/server-clock";
import { activeSos, fetchSos, sosRemovedSchema, sosRowSchema } from "@pinpoint/core/sos";

export type ChannelStatus = "connecting" | "live" | "offline";

export type RoomLive = {
  /** Last-known position per user id. Times here and in `presence` and `etas` are on this device's clock. */
  locations: Record<string, MemberLocation>;
  /** Shared pins plus your own private ones, newest first. */
  pins: Pin[];
  /** User ids with the room open right now (Realtime presence). */
  online: ReadonlySet<string>;
  /** What members publish in Realtime presence (ETA, SOS, battery…), by user id. */
  presence: Record<string, PresenceExtras>;
  /** What members navigating somewhere have published, by user id. */
  etas: Record<string, EtaShare>;
  /** Publish (or with null, withdraw) your own ETA. */
  shareEta: (eta: EtaShare | null) => void;
  /** Change your own published extras; `undefined` values withdraw that item. */
  updatePresence: (patch: Partial<PresenceExtras>) => void;
  /** Everyone's active SOS, by user id. */
  sos: Record<string, SosAlert>;
  /** Only those in the database; null until they've been loaded. */
  storedSos: Record<string, SosAlert> | null;
  /** False when SOS alerts aren't stored in the database (migration not run): they end with the app. */
  sosAvailable: boolean;
  /** Show your own SOS change right away. */
  applySos: (userId: string, sos: SosAlert | null) => void;
  status: ChannelStatus;
  /** Emoji reactions on the pins you can see. */
  reactions: Reaction[];
  /** False when reactions aren't set up in the database (migration not run). */
  reactionsAvailable: boolean;
  /** Apply your own reaction change right away. */
  applyReaction: (reaction: Reaction, on: boolean) => void;
  /** The room's polls, newest first. */
  polls: Poll[];
  /** False when polls aren't set up in the database (migration not run). */
  pollsAvailable: boolean;
  /** True once polls have been loaded at least once. */
  pollsLoaded: boolean;
  /** Reload polls now (after your own vote or change). */
  reloadPolls: () => void;
  /** Room chat, oldest first. */
  messages: ChatMessage[];
  /** False when chat isn't set up in the database (migration not run). */
  chatAvailable: boolean;
  /** True once the chat history has been loaded at least once. */
  messagesLoaded: boolean;
  /** Show a message you just posted right away (the broadcast may arrive later). */
  applyMessage: (message: ChatMessage) => void;
  forgetMessage: (id: string) => void;
  /** Set when positions or pins couldn't be loaded (e.g. a migration hasn't been run). */
  loadError: string | null;
  /** Apply the result of your own create/update right away (private pins are never broadcast). */
  applyPin: (pin: Pin) => void;
  /** Drop a pin you just deleted. */
  forgetPin: (id: string) => void;
};

const EMPTY_SET: ReadonlySet<string> = new Set();

const CLOCK_CHECK_MS = 10_000;
/** The clock moving this much against the time that really passed means it was set. */
const CLOCK_JUMP_MS = 2_000;

function without<T>(record: Record<string, T>, key: string): Record<string, T> {
  if (!(key in record)) return record;
  const next = { ...record };
  delete next[key];
  return next;
}

/**
 * Subscribes to the room's private channel: position and shared-pin broadcasts (sent by database
 * triggers) and presence. Positions and pins are (re)loaded on connect and every reconnect, so nothing
 * is missed while offline.
 */
export function useRoomChannel(roomId: string, userId: string): RoomLive {
  // Positions and presence are kept in server time and converted on the way out, so that they stay
  // comparable when this device's clock is set.
  const [serverLocations, setLocations] = useState<Record<string, MemberLocation>>({});
  const [pinsById, setPinsById] = useState<Record<string, Pin>>({});
  const [online, setOnline] = useState<ReadonlySet<string>>(EMPTY_SET);
  const [serverPresence, setPresence] = useState<Record<string, PresenceExtras>>({});
  const [serverSos, setSos] = useState<Record<string, SosAlert> | null>(null);
  const [sosAvailable, setSosAvailable] = useState(true);
  const clockOffset = useSyncExternalStore(subscribeServerClock, getServerClockOffset, () => 0);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [reactionsByKey, setReactionsByKey] = useState<Record<string, Reaction>>({});
  const [polls, setPolls] = useState<Poll[]>([]);
  const [pollsAvailable, setPollsAvailable] = useState(true);
  const [pollsLoaded, setPollsLoaded] = useState(false);
  const reloadPollsRef = useRef<() => void>(() => {});
  const [reactionsAvailable, setReactionsAvailable] = useState(true);
  const [chatAvailable, setChatAvailable] = useState(true);
  const [messagesLoaded, setMessagesLoaded] = useState(false);
  const channelRef = useRef<RealtimeChannel | null>(null);
  /** Your current presence extras (server time), re-sent on every (re)connect. */
  const mine = useRef<PresenceExtras>({});
  const [status, setStatus] = useState<ChannelStatus>("connecting");
  const [loadError, setLoadError] = useState<string | null>(null);

  const pinsRef = useRef(pinsById);
  useEffect(() => {
    pinsRef.current = pinsById;
  }, [pinsById]);

  useEffect(() => {
    const supabase = getSupabase();
    let cancelled = false;

    const upsertLocation = (location: MemberLocation) =>
      setLocations((prev) => ({ ...prev, [location.userId]: newer(prev[location.userId], location) }));
    const upsertPin = (pin: Pin) => setPinsById((prev) => ({ ...prev, [pin.id]: newerPin(prev[pin.id], pin) }));

    const loadLocations = async () => {
      const rows = await fetchLocations(roomId);
      if (cancelled) return;
      setLocations((prev) => {
        const next: Record<string, MemberLocation> = {};
        for (const row of rows) next[row.userId] = newer(prev[row.userId], row);
        return next;
      });
    };

    const loadPins = async () => {
      const rows = await fetchPins(roomId);
      if (cancelled) return;
      setPinsById(Object.fromEntries(rows.map((pin) => [pin.id, pin])));
    };

    // Counts changes, to notice one that arrives while the list is loading.
    let sosChanges = 0;
    const changeSos = (change: (prev: Record<string, SosAlert>) => Record<string, SosAlert>) => {
      sosChanges++;
      setSos((prev) => change(prev ?? {}));
    };
    const loadSos = async () => {
      try {
        let before: number;
        let rows: Record<string, SosAlert>;
        do {
          before = sosChanges;
          rows = await fetchSos(roomId);
          if (cancelled) return;
        } while (before !== sosChanges);
        setSos(rows);
        setSosAvailable(true);
      } catch (err) {
        if (!cancelled && isNotSetUp(err)) setSosAvailable(false);
      }
    };

    // Chat is optional (its own migration); failing to load it never blocks the map.
    const loadMessages = async () => {
      try {
        const rows = await fetchMessages(roomId);
        if (cancelled) return;
        setMessages((prev) => mergeMessages(prev, rows));
        setChatAvailable(true);
        setMessagesLoaded(true);
      } catch {
        if (!cancelled) setChatAvailable(false);
      }
    };

    const loadReactions = async () => {
      try {
        const rows = await fetchReactions(roomId);
        if (cancelled) return;
        setReactionsByKey(Object.fromEntries(rows.map((r) => [reactionKey(r), r])));
        setReactionsAvailable(true);
      } catch {
        if (!cancelled) setReactionsAvailable(false);
      }
    };

    // Polls change in several tables; a change notice just triggers a (coalesced) reload.
    let pollTimer: ReturnType<typeof setTimeout> | undefined;
    const loadPolls = async () => {
      try {
        const rows = await fetchPolls(roomId);
        if (cancelled) return;
        setPolls(rows);
        setPollsAvailable(true);
        setPollsLoaded(true);
      } catch {
        if (!cancelled) setPollsAvailable(false);
      }
    };
    const schedulePolls = () => {
      clearTimeout(pollTimer);
      pollTimer = setTimeout(() => void loadPolls(), 250);
    };
    reloadPollsRef.current = schedulePolls;

    const load = async () => {
      void loadSos();
      void loadMessages();
      void loadPolls();
      void loadReactions();
      const results = await Promise.allSettled([loadLocations(), loadPins()]);
      if (cancelled) return;
      const failed = results.find((r) => r.status === "rejected");
      setLoadError(failed ? friendlyError(failed.reason) : null);
    };

    void load();

    // When this device's clock is set, any request measures it again.
    const clockDrift = () => Date.now() - performance.now();
    let drift = clockDrift();
    const clockTimer = setInterval(() => {
      const next = clockDrift();
      if (Math.abs(next - drift) > CLOCK_JUMP_MS) void loadLocations().catch(() => {});
      drift = next;
    }, CLOCK_CHECK_MS);

    const close = openChannel(
      supabase,
      roomChannelTopic(roomId),
      { config: { private: true, presence: { key: userId, enabled: true } } },
      (channel) =>
        channel
          .on("broadcast", { event: "location" }, ({ payload }) => {
            const parsed = locationRowSchema.safeParse(payload);
            if (parsed.success) upsertLocation(parsed.data);
          })
          .on("broadcast", { event: "location_removed" }, ({ payload }) => {
            const parsed = locationRemovedSchema.safeParse(payload);
            if (parsed.success) setLocations((prev) => without(prev, parsed.data.user_id));
          })
          .on("broadcast", { event: "sos_changed" }, ({ payload }) => {
            const parsed = sosRowSchema.safeParse(payload);
            if (parsed.success) changeSos((prev) => ({ ...prev, [parsed.data.userId]: parsed.data.sos }));
          })
          .on("broadcast", { event: "sos_removed" }, ({ payload }) => {
            const parsed = sosRemovedSchema.safeParse(payload);
            if (parsed.success) changeSos((prev) => without(prev, parsed.data.user_id));
          })
          .on("broadcast", { event: "pin_upserted" }, ({ payload }) => {
            const parsed = pinRowSchema.safeParse(payload);
            if (parsed.success) upsertPin(parsed.data);
          })
          .on("broadcast", { event: "pin_removed" }, ({ payload }) => {
            const parsed = pinRemovedSchema.safeParse(payload);
            if (!parsed.success) return;
            // "Removed" can also mean one of *your* pins was made private (maybe on another device),
            // in which case you should still see it. Reload your own pins instead of guessing.
            if (pinsRef.current[parsed.data.id]?.owner_id === userId) void loadPins().catch(() => {});
            else setPinsById((prev) => without(prev, parsed.data.id));
          })
          .on("broadcast", { event: "reaction_added" }, ({ payload }) => {
            const parsed = reactionSchema.safeParse(payload);
            if (parsed.success) setReactionsByKey((prev) => ({ ...prev, [reactionKey(parsed.data)]: parsed.data }));
          })
          .on("broadcast", { event: "reaction_removed" }, ({ payload }) => {
            const parsed = reactionSchema.safeParse(payload);
            if (parsed.success) setReactionsByKey((prev) => without(prev, reactionKey(parsed.data)));
          })
          .on("broadcast", { event: "poll_changed" }, ({ payload }) => {
            if (pollChangedSchema.safeParse(payload).success) schedulePolls();
          })
          .on("broadcast", { event: "message" }, ({ payload }) => {
            const parsed = messageRowSchema.safeParse(payload);
            if (parsed.success) setMessages((prev) => mergeMessages(prev, [parsed.data]));
          })
          .on("broadcast", { event: "message_removed" }, ({ payload }) => {
            const parsed = messageRemovedSchema.safeParse(payload);
            if (parsed.success) setMessages((prev) => prev.filter((m) => m.id !== parsed.data.id));
          })
          .on("presence", { event: "sync" }, () => {
            if (cancelled) return;
            const state = channel.presenceState();
            setOnline(new Set(Object.keys(state)));
            setPresence(parsePresence(state));
          })
          .subscribe((state, err) => {
            if (cancelled) return;
            if (state === "SUBSCRIBED") {
              setStatus("live");
              channelRef.current = channel;
              void channel.track(presencePayload(mine.current));
              void load();
            } else if (state === "CHANNEL_ERROR" || state === "TIMED_OUT") {
              // Realtime keeps retrying on its own; show the map as possibly out of date meanwhile.
              setStatus("offline");
              if (err) console.warn(`Realtime ${roomChannelTopic(roomId)}:`, err.message);
            } else if (state === "CLOSED") {
              setStatus("offline");
            }
          }),
    );

    return () => {
      cancelled = true;
      channelRef.current = null;
      setPresence({});
      setSos(null);
      setMessages([]);
      setMessagesLoaded(false);
      setReactionsByKey({});
      setPolls([]);
      setPollsLoaded(false);
      clearTimeout(pollTimer);
      clearInterval(clockTimer);
      reloadPollsRef.current = () => {};
      close();
    };
  }, [roomId, userId]);

  const updatePresence = useCallback((patch: Partial<PresenceExtras>) => {
    const next: PresenceExtras = { ...mine.current, ...shiftTimes(patch, getServerClockOffset()) };
    for (const k of Object.keys(next) as (keyof PresenceExtras)[]) if (next[k] === undefined) delete next[k];
    mine.current = next;
    void channelRef.current?.track(presencePayload(next));
  }, []);
  const shareEta = useCallback((eta: EtaShare | null) => updatePresence({ eta: eta ?? undefined }), [updatePresence]);

  const locations = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(serverLocations).map(([id, l]) => [id, { ...l, updatedAt: l.updatedAt - clockOffset }]),
      ),
    [serverLocations, clockOffset],
  );
  const presence = useMemo(
    () =>
      Object.fromEntries(Object.entries(serverPresence).map(([id, extras]) => [id, shiftTimes(extras, -clockOffset)])),
    [serverPresence, clockOffset],
  );
  const storedSos = useMemo(
    () =>
      serverSos &&
      Object.fromEntries(
        Object.entries(serverSos).map(([id, { at, startedAt = at, ...sos }]) => [
          id,
          { ...sos, at: at - clockOffset, startedAt: startedAt - clockOffset },
        ]),
      ),
    [serverSos, clockOffset],
  );
  const sos = useMemo(() => activeSos(storedSos, presence), [storedSos, presence]);
  const applySos = useCallback(
    (id: string, alert: SosAlert | null) =>
      setSos((prev) => {
        if (!alert) return prev && without(prev, id);
        return { ...prev, [id]: shiftTimes({ sos: alert }, getServerClockOffset()).sos };
      }),
    [],
  );
  const etas = useMemo(() => {
    const out: Record<string, EtaShare> = {};
    for (const [userId, p] of Object.entries(presence)) if (p.eta) out[userId] = p.eta;
    return out;
  }, [presence]);

  const applyPin = useCallback(
    (pin: Pin) => setPinsById((prev) => ({ ...prev, [pin.id]: newerPin(prev[pin.id], pin) })),
    [],
  );
  const forgetPin = useCallback((id: string) => setPinsById((prev) => without(prev, id)), []);

  const pins = useMemo(
    () => Object.values(pinsById).sort((a, b) => b.created_at.localeCompare(a.created_at)),
    [pinsById],
  );

  const applyReaction = useCallback(
    (reaction: Reaction, on: boolean) =>
      setReactionsByKey((prev) =>
        on ? { ...prev, [reactionKey(reaction)]: reaction } : without(prev, reactionKey(reaction)),
      ),
    [],
  );
  // Only reactions on pins you can still see.
  const reactions = useMemo(
    () => Object.values(reactionsByKey).filter((r) => r.pin_id in pinsById),
    [reactionsByKey, pinsById],
  );

  const reloadPolls = useCallback(() => reloadPollsRef.current(), []);

  const applyMessage = useCallback((message: ChatMessage) => setMessages((prev) => mergeMessages(prev, [message])), []);
  const forgetMessage = useCallback((id: string) => setMessages((prev) => prev.filter((m) => m.id !== id)), []);

  return {
    locations,
    pins,
    online,
    presence,
    etas,
    shareEta,
    updatePresence,
    sos,
    storedSos,
    sosAvailable,
    applySos,
    reactions,
    reactionsAvailable,
    applyReaction,
    polls,
    pollsAvailable,
    pollsLoaded,
    reloadPolls,
    messages,
    chatAvailable,
    messagesLoaded,
    applyMessage,
    forgetMessage,
    status,
    loadError,
    applyPin,
    forgetPin,
  };
}

function presencePayload(extras: PresenceExtras) {
  return { online_at: new Date().toISOString(), ...extras };
}
