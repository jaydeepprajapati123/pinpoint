"use client";

import { MapPin, ShieldCheck, Siren } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { formatDistance } from "@pinpoint/core/directions";
import { distanceMeters, type LatLng } from "@pinpoint/core/geo/distance";
import { formatAgo } from "@pinpoint/core/geo/freshness";
import type { SosAlert } from "@pinpoint/core/presence";
import type { ActiveSos } from "@pinpoint/core/use-sos";
import { ConfirmDialog } from "./confirm-dialog";

/** Red button that asks before sending an SOS with your exact position to the room. */
export function SosButton({
  onSend,
  stays,
  docked = false,
}: {
  onSend: () => Promise<void>;
  /** It's stored, so it outlives this page and reaches phones that aren't showing the room. */
  stays: boolean;
  docked?: boolean;
}) {
  const [confirming, setConfirming] = useState(false);
  return (
    <>
      <Button
        className={
          docked
            ? "h-12 rounded-full bg-sos/12 px-4 text-[15px] font-bold tracking-wide text-sos hover:bg-sos hover:text-white dark:bg-sos/20"
            : "pointer-events-auto h-10 rounded-full bg-sos px-3.5 font-bold tracking-wide text-white shadow-lg hover:bg-sos/90"
        }
        onClick={() => setConfirming(true)}
        aria-label="Send an SOS to the room"
        title="Send an SOS to the room"
      >
        <Siren className="size-4" aria-hidden /> SOS
      </Button>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Send an SOS?"
        description={`Everyone in the room${stays ? "" : " with it open"} gets an alert and sees your exact location, even if you aren't sharing your location. It stays until you say you're safe${stays ? "" : " or close the room"}. This doesn't call emergency services.`}
        confirmLabel="Send SOS"
        destructive
        onConfirm={onSend}
      />
    </>
  );
}

/** Shown to you while your SOS is active. */
export function MySosBanner({
  sos,
  delivered,
  now,
  onCancel,
}: {
  sos: SosAlert;
  /** False while the room may not have it yet. */
  delivered: boolean;
  now: number;
  onCancel: () => void;
}) {
  return (
    <div
      className="pointer-events-auto flex items-center gap-2 rounded-2xl bg-red-600 py-2 pr-2 pl-3.5 text-sm font-medium text-white shadow-lg animate-in fade-in slide-in-from-top-2"
      role="status"
    >
      <Siren className="size-4 shrink-0 animate-pulse" aria-hidden />
      <span className="min-w-0 flex-1">
        {delivered
          ? `SOS sent ${formatAgo(sos.startedAt ?? sos.at, now)}. The room can see where you are.`
          : "Sending your SOS… Not everyone may have it yet, so keep this page open."}
      </span>
      <Button size="sm" variant="secondary" className="shrink-0 rounded-full" onClick={onCancel}>
        <ShieldCheck /> I&apos;m safe
      </Button>
    </div>
  );
}

/** One alert per member who has raised an SOS. */
export function SosAlerts({
  alerts,
  me,
  now,
  onShow,
}: {
  alerts: ActiveSos[];
  /** Your position, to say how far away they are. */
  me: LatLng | null;
  now: number;
  onShow: (userId: string) => void;
}) {
  if (alerts.length === 0) return null;
  return (
    <div className="pointer-events-auto flex w-full max-w-md flex-col gap-1.5" role="alert">
      {alerts.map(({ userId, name, sos }) => (
        <div
          key={userId}
          className="flex items-center gap-2 rounded-2xl bg-red-600 py-2 pr-2 pl-3.5 text-sm text-white shadow-lg animate-in fade-in slide-in-from-top-2"
        >
          <Siren className="size-4 shrink-0 animate-pulse" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="font-semibold">{name} sent an SOS</span>
            <span className="block text-xs text-white/85">
              {formatAgo(sos.startedAt ?? sos.at, now)}
              {me && ` · ${formatDistance(distanceMeters(me, sos))} from you`}
            </span>
          </span>
          <Button size="sm" variant="secondary" className="shrink-0 rounded-full" onClick={() => onShow(userId)}>
            <MapPin /> Show
          </Button>
        </div>
      ))}
    </div>
  );
}
