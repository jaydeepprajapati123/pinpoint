"use client";

import { Navigation, TriangleAlert } from "lucide-react";
import { useId, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { friendlyError } from "@/lib/errors";
import {
  geolocationErrorMessage,
  geolocationUnavailableReason,
  getCurrentPosition,
  isGeolocationError,
} from "@/lib/geo/geolocation";
import { setSharing } from "@/lib/locations";

const subscribeNever = () => () => {};

export function ShareToggle({
  roomId,
  userId,
  sharing,
  locationError,
  onChanged,
}: {
  roomId: string;
  userId: string;
  sharing: boolean;
  /** Non-fatal problem from the position watcher, e.g. a timeout. */
  locationError: string | null;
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
      if (!on) toast.success("Location sharing stopped. Your position was removed from the room.");
    } catch (err) {
      toast.error(isGeolocationError(err) ? geolocationErrorMessage(err) : friendlyError(err));
    } finally {
      setPending(null);
    }
  }

  return (
    <section className="flex flex-col gap-2 rounded-xl border bg-card p-3" aria-label="Location sharing">
      <div className="flex items-center gap-3">
        <span
          className={
            checked
              ? "flex size-8 items-center justify-center rounded-full bg-primary text-primary-foreground"
              : "flex size-8 items-center justify-center rounded-full bg-muted text-muted-foreground"
          }
          aria-hidden
        >
          <Navigation className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <label htmlFor={id} className="text-sm font-medium">
            Share my location
          </label>
          <p className="text-xs text-muted-foreground">
            {checked ? "Everyone in this room can see where you are." : "Only you know where you are."}
          </p>
        </div>
        <Switch
          id={id}
          checked={checked}
          disabled={pending !== null || (!!unavailable && !sharing)}
          onCheckedChange={(on) => void toggle(on)}
        />
      </div>

      {unavailable && !sharing && <Note>{unavailable}</Note>}
      {sharing && locationError && <Note>{locationError}</Note>}
      {sharing && !locationError && (
        <p className="text-xs text-muted-foreground">
          Keep this page open. Phones pause sharing when the screen locks or you switch apps.
        </p>
      )}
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
