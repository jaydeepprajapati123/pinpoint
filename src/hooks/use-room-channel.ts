"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import {
  fetchMessages,
  mergeMessages,
  messageRemovedSchema,
  messageRowSchema,
  type ChatMessage,
} from "@/lib/chat";
import type { EtaShare } from "@/lib/eta";
import { parsePresence, type PresenceExtras } from "@/lib/presence";
import { friendlyError } from "@/lib/errors";
import {
  fetchLocations,
  locationRemovedSchema,
  locationRowSchema,
  newer,
  roomChannelTopic,
  type MemberLocation,
} from "@/lib/locations";
import { fetchPins, newerPin, pinRemovedSchema, pinRowSchema, type Pin } from "@/lib/pins";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { openChannel } from "@/lib/supabase/realtime";

export type ChannelStatus = "connecting" | "live" | "offline";

export type RoomLive = {
  /** Last-known position per user id. */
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
  status: ChannelStatus;
  /** Room chat, oldest first. */
  messages: ChatMessage[];
  /** False when chat isn't set up in the database (migration not run). */
  chatAvailable: boolean;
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
  const [locations, setLocations] = useState<Record<string, MemberLocation>>({});
  const [pinsById, setPinsById] = useState<Record<string, Pin>>({});
  const [online, setOnline] = useState<ReadonlySet<string>>(EMPTY_SET);
  const [presence, setPresence] = useState<Record<string, PresenceExtras>>({});
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatAvailable, setChatAvailable] = useState(true);
  const channelRef = useRef<RealtimeChannel | null>(null);
  /** Your current presence extras, re-sent on every (re)connect. */
  const mine = useRef<PresenceExtras>({});
  const [status, setStatus] = useState<ChannelStatus>("connecting");
  const [loadError, setLoadError] = useState<string | null>(null);

  const pinsRef = useRef(pinsById);
  useEffect(() => {
    pinsRef.current = pinsById;
  }, [pinsById]);

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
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

    // Chat is optional (its own migration); failing to load it never blocks the map.
    const loadMessages = async () => {
      try {
        const rows = await fetchMessages(roomId);
        if (cancelled) return;
        setMessages((prev) => mergeMessages(prev, rows));
        setChatAvailable(true);
      } catch {
        if (!cancelled) setChatAvailable(false);
      }
    };

    const load = async () => {
      void loadMessages();
      const results = await Promise.allSettled([loadLocations(), loadPins()]);
      if (cancelled) return;
      const failed = results.find((r) => r.status === "rejected");
      setLoadError(failed ? friendlyError(failed.reason) : null);
    };

    void load();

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
      setMessages([]);
      close();
    };
  }, [roomId, userId]);

  const updatePresence = useCallback((patch: Partial<PresenceExtras>) => {
    const next: PresenceExtras = { ...mine.current, ...patch };
    for (const k of Object.keys(next) as (keyof PresenceExtras)[]) if (next[k] === undefined) delete next[k];
    mine.current = next;
    void channelRef.current?.track(presencePayload(next));
  }, []);
  const shareEta = useCallback((eta: EtaShare | null) => updatePresence({ eta: eta ?? undefined }), [updatePresence]);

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
    messages,
    chatAvailable,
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
