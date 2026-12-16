"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { friendlyError, isNotSetUp } from "@pinpoint/core/errors";
import { LocateError } from "@pinpoint/core/geo/locate-error";
import type { Notify } from "@pinpoint/core/notify";
import type { SosAlert } from "@pinpoint/core/presence";
import { endSos, moveSos, sendSos, type SosPosition } from "@pinpoint/core/sos";
import type { RoomLive } from "@pinpoint/core/use-room-channel";

export type ActiveSos = { userId: string; name: string; sos: SosAlert };

const MOVE_EVERY_MS = 30_000;
const RETRY_EVERY_MS = 10_000;

/** Your own SOS in this room, and everyone else's. */
export function useSos({
  roomId,
  userId,
  memberIds,
  nameOf,
  live,
  locate,
  travelsWithYou,
  notify,
  onRaised,
}: {
  roomId: string;
  userId: string;
  memberIds: string[];
  nameOf: (userId: string) => string;
  live: RoomLive;
  locate: () => Promise<SosPosition>;
  /** On a phone: keep your SOS up to date even if it was raised before the app restarted. */
  travelsWithYou: boolean;
  notify: Notify;
  /** Someone else's SOS showed up. */
  onRaised: (alert: ActiveSos) => void;
}) {
  const { sos, storedSos, applySos, updatePresence } = live;
  /** Raised here, but not in the database (yet). */
  const [unsaved, setUnsaved] = useState<SosAlert | null>(null);
  const stored = storedSos?.[userId] ?? null;
  const mine = stored ?? unsaved;
  const raisedHere = useRef(false);
  /** Changes when you send or cancel, so that what was still running for the previous one is ignored. */
  const turn = useRef(0);

  useEffect(
    () => updatePresence({ sos: mine ? { ...mine, stored: mine === stored } : undefined }),
    [mine, stored, updatePresence],
  );

  const save = async (alert: SosAlert): Promise<"stored" | "live" | "failed"> => {
    const current = turn.current;
    try {
      await sendSos(roomId, alert);
    } catch (err) {
      return isNotSetUp(err) ? "live" : "failed";
    }
    if (turn.current !== current) {
      // "I'm safe" was pressed while this was on its way.
      await endSos(roomId).catch(() => {});
    } else {
      applySos(userId, alert);
      setUnsaved(null);
    }
    return "stored";
  };

  const send = async () => {
    const current = ++turn.current;
    let position: SosPosition;
    try {
      position = await locate();
    } catch (err) {
      notify("Your SOS wasn't sent", "error", err instanceof LocateError ? err.message : friendlyError(err));
      return;
    }
    if (turn.current !== current) return;
    const now = Date.now();
    const alert = { ...position, at: now, startedAt: now };
    raisedHere.current = true;
    setUnsaved(alert);
    const result = await save(alert);
    if (turn.current !== current) return;
    if (result === "stored") notify("SOS sent. Everyone in the room gets an alert.", "success");
    else if (result === "live") notify("SOS sent. Everyone with the room open can see where you are.", "success");
    else notify("Your SOS may not have reached everyone yet. Pinpoint keeps trying.", "error");
  };

  const cancel = async () => {
    turn.current++;
    setUnsaved(null);
    applySos(userId, null);
    try {
      await endSos(roomId);
    } catch (err) {
      if (!isNotSetUp(err)) {
        if (stored) applySos(userId, stored);
        else setUnsaved(unsaved);
        notify("Couldn't tell the room you're safe. Try again.", "error");
        return;
      }
    }
    raisedHere.current = false;
    notify("SOS ended. The room was told you're safe.");
  };

  const refresh = useEffectEvent(async () => {
    if (!mine || !(travelsWithYou || raisedHere.current)) return;
    const current = turn.current;
    const position = await locate().catch(() => null);
    if (turn.current !== current) return;
    const moved: SosAlert = position ? { ...mine, ...position, at: Date.now() } : mine;
    if (!stored) {
      setUnsaved(moved);
      await save(moved);
    } else if (position) {
      const active = await moveSos(roomId, position).catch(() => null);
      if (turn.current !== current || active === null) return;
      applySos(userId, active ? moved : null);
    }
  });
  const everyMs = mine ? (stored || !live.sosAvailable ? MOVE_EVERY_MS : RETRY_EVERY_MS) : null;
  useEffect(() => {
    if (everyMs === null) return;
    const id = setInterval(() => void refresh(), everyMs);
    return () => clearInterval(id);
  }, [everyMs]);

  const others = useMemo<ActiveSos[]>(
    () =>
      memberIds.flatMap((id) => (id !== userId && sos[id] ? [{ userId: id, name: nameOf(id), sos: sos[id] }] : [])),
    [memberIds, sos, userId, nameOf],
  );

  // Announce each one once, and say so when it ends.
  const announced = useRef(new Map<string, string>());
  const announce = useEffectEvent((alerts: ActiveSos[]) => {
    const before = announced.current;
    announced.current = new Map(alerts.map((a) => [a.userId, a.name]));
    for (const alert of alerts) if (!before.has(alert.userId)) onRaised(alert);
    for (const [id, name] of before) {
      if (!announced.current.has(id)) notify(`${name} is no longer sending an SOS`, "success");
    }
  });
  useEffect(() => announce(others), [others]);

  /** False while the room may not know about yours yet. */
  const delivered = stored !== null || !live.sosAvailable;
  return { mine, delivered, others, send, cancel };
}
