"use client";

import { Crosshair, Navigation, Timer, TriangleAlert } from "lucide-react";
import { useId, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { friendlyError } from "@pinpoint/core/errors";
import {
  geolocationErrorMessage,
  geolocationUnavailableReason,
  getCurrentPosition,
  isGeolocationError,
} from "@/lib/geo/geolocation";
import { setSharing } from "@pinpoint/core/locations";
import { formatTimeLeft, SHARE_DURATIONS, type ShareTimer } from "@pinpoint/core/share-timer";
import { cn } from "@/lib/utils";

const subscribeNever = () => () => {};

export function ShareToggle({
  roomId,
  userId,
  sharing,
  locationError,
  timer = null,
  now = 0,
  onTimerChange,
  approximate = false,
  onApproximateChange,
  onChanged,
}: {
  roomId: string;
  userId: string;
  sharing: boolean;
  /** Non-fatal problem from the position watcher, e.g. a timeout. */
  locationError: string | null;
  /** When sharing turns itself off (this device only). */
  timer?: ShareTimer;
  now?: number;
  onTimerChange?: (timer: ShareTimer) => void;
  /** Share a ~500 m area instead of your exact position. */
  approximate?: boolean;
  onApproximateChange?: (on: boolean) => void;
  /** Reload room state so `sharing` reflects the change right away. */
  onChanged: () => Promise<void>;
}) {
  const id = useId();
  const [pending, setPending] = useState<boolean | null>(null);
  const unavailable = useSyncExternalStore(subscribeNever, geolocationUnavailableReason, () => null);
  const checked = pending ?? sharing;

  async function toggle(on: boolean) {
    setPending(on);
    try {
      // Ask for permission (and get a first fix) before telling the room we're sharing.
      if (on) await getCurrentPosition();
      await setSharing(roomId, userId, on);
      await onChanged();
      onTimerChange?.(null);
      if (!on) toast.success("Location sharing stopped. Your position was removed from the room.");
    } catch (err) {
      toast.error(isGeolocationError(err) ? geolocationErrorMessage(err) : friendlyError(err));
    } finally {
      setPending(null);
    }
  }

  return (
    <section className="flex flex-col gap-1.5" aria-label="Location sharing">
      <div
        className={cn(
          "flex h-12 items-center gap-2.5 rounded-2xl px-2.5 transition-colors",
          checked ? "bg-accent text-accent-foreground" : "bg-muted",
        )}
      >
        <span
          className={cn(
            "flex size-8 shrink-0 items-center justify-center rounded-full transition-colors",
            checked ? "bg-primary text-primary-foreground" : "bg-card text-muted-foreground",
          )}
          aria-hidden
        >
          <Navigation className="size-4" />
        </span>
        <div className="min-w-0 flex-1 leading-tight">
          <label htmlFor={id} className="block truncate text-sm font-semibold">
            Share my location
          </label>
          <p className={cn("truncate text-xs", checked ? "text-accent-foreground/75" : "text-muted-foreground")}>
            {!checked
              ? "Only you know where you are"
              : approximate
                ? "Room sees a ~500 m area"
                : timer?.kind === "for"
                ? `Visible · stops in ${formatTimeLeft(timer.until, now)}`
                : timer?.kind === "arrive"
                  ? "Visible · stops when you arrive"
                  : "Visible to the room"}
          </p>
        </div>
        <Switch
          id={id}
          checked={checked}
          disabled={pending !== null || (!!unavailable && !sharing)}
          onCheckedChange={(on) => void toggle(on)}
        />
      </div>

      {sharing && onTimerChange && (
        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Stop sharing automatically">
          <Timer className="mr-0.5 size-3.5 text-muted-foreground" aria-hidden />
          <TimerChip selected={timer === null} onClick={() => onTimerChange(null)}>
            Keep on
          </TimerChip>
          {SHARE_DURATIONS.map((d) => (
            <TimerChip
              key={d.label}
              selected={timer?.kind === "for" && timer.label === d.label}
              onClick={() => onTimerChange({ kind: "for", until: Date.now() + d.ms, label: d.label })}
            >
              {d.label}
            </TimerChip>
          ))}
          <TimerChip selected={timer?.kind === "arrive"} onClick={() => onTimerChange({ kind: "arrive" })}>
            Until I arrive
          </TimerChip>
        </div>
      )}
      {sharing && onApproximateChange && (
        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="How precise">
          <Crosshair className="mr-0.5 size-3.5 text-muted-foreground" aria-hidden />
          <TimerChip selected={!approximate} onClick={() => onApproximateChange(false)}>
            Exact
          </TimerChip>
          <TimerChip selected={approximate} onClick={() => onApproximateChange(true)}>
            Approximate (~500 m)
          </TimerChip>
        </div>
      )}
      {unavailable && !sharing && <Note>{unavailable}</Note>}
      {sharing && locationError && <Note>{locationError}</Note>}
    </section>
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex gap-1.5 text-xs text-amber-700 dark:text-amber-400">
      <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden />
      {children}
    </p>
  );
}

function TimerChip({
  selected,
  onClick,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        "rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
        selected ? "border-primary bg-primary text-primary-foreground" : "bg-card text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}
