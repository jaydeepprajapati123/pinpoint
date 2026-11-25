"use client";

import {
  ArrowUp,
  Bike,
  Car,
  CornerUpLeft,
  CornerUpRight,
  Flag,
  Footprints,
  LoaderCircle,
  MoveUpLeft,
  MoveUpRight,
  Navigation,
  RefreshCw,
  RotateCcw,
  Route as RouteIcon,
  Undo2,
  X,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import type { DirectionsState } from "@/hooks/use-directions";
import { formatArrival, formatDistance, formatDuration } from "@/lib/directions";
import { TRAVEL_MODES, type Maneuver, type TravelMode } from "@/lib/routing/types";
import { cn } from "@/lib/utils";

const MODE_META: Record<TravelMode, { label: string; icon: LucideIcon }> = {
  car: { label: "Car", icon: Car },
  walk: { label: "Walk", icon: Footprints },
  bike: { label: "Bike", icon: Bike },
};

const MANEUVER_ICON: Record<Maneuver, LucideIcon> = {
  depart: Navigation,
  arrive: Flag,
  straight: ArrowUp,
  left: CornerUpLeft,
  right: CornerUpRight,
  "slight-left": MoveUpLeft,
  "slight-right": MoveUpRight,
  "sharp-left": CornerUpLeft,
  "sharp-right": CornerUpRight,
  uturn: Undo2,
  roundabout: RotateCcw,
};

export function DirectionsPanel({
  state,
  mode,
  now,
  onModeChange,
  onRefresh,
  onClose,
  onRemoveStop,
  children,
}: {
  state: Exclude<DirectionsState, { status: "idle" }>;
  mode: TravelMode;
  now: number;
  onModeChange: (mode: TravelMode) => void;
  onRefresh: () => void;
  onClose: () => void;
  onRemoveStop: (pinId: string) => void;
  /** Extra content under the summary (the stop finder). */
  children?: React.ReactNode;
}) {
  const busy = state.status === "locating" || state.status === "loading";
  const ref = useRef<HTMLElement>(null);

  // The side panel may be scrolled down (e.g. to the pin list); bring directions into view.
  const pinId = state.target.pinId;
  useEffect(() => {
    ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [pinId]);

  return (
    <section
      ref={ref}
      className="flex scroll-mt-2 flex-col gap-3 rounded-xl border bg-card p-3"
      aria-label="Directions"
    >
      <div className="flex items-start gap-2">
        <RouteIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
        <h2 className="min-w-0 flex-1 text-sm font-medium break-words">
          Directions to <span className="font-semibold">{state.target.title}</span>
        </h2>
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={onClose}
          aria-label="Close directions"
          title="Close directions"
        >
          <X />
        </Button>
      </div>

      <div
        className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1"
        role="radiogroup"
        aria-label="Travel mode"
      >
        {TRAVEL_MODES.map((m) => {
          const { label, icon: Icon } = MODE_META[m];
          return (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={mode === m}
              onClick={() => onModeChange(m)}
              className={cn(
                "flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium text-muted-foreground transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                mode === m && "bg-background text-foreground shadow-sm",
              )}
            >
              <Icon className="size-3.5" aria-hidden /> {label}
            </button>
          );
        })}
      </div>

      {busy && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
          <LoaderCircle className="size-4 animate-spin" aria-hidden />
          {state.status === "locating" ? "Finding your location…" : "Getting the route…"}
        </p>
      )}

      {state.status === "error" && (
        <div className="flex flex-col items-start gap-2" role="alert">
          <p className="text-sm text-destructive">{state.message}</p>
          <Button size="sm" variant="outline" onClick={onRefresh}>
            <RefreshCw /> Try again
          </Button>
        </div>
      )}

      {state.status === "ready" && (
        <>
          <div className="flex items-end justify-between gap-2">
            <div>
              <p className="text-lg leading-tight font-semibold">{formatDuration(state.route.durationS)}</p>
              <p className="text-xs text-muted-foreground">
                {formatDistance(state.route.distanceM)} · arrive around{" "}
                {formatArrival(state.route.durationS, now)}
              </p>
            </div>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={onRefresh}
              aria-label="Update from my current location"
              title="Update from my current location"
            >
              <RefreshCw />
            </Button>
          </div>

          {state.stops.length > 0 && (
            <ol className="flex flex-col gap-1" aria-label="Stops on the way">
              {state.stops.map((stop, i) => (
                <li key={stop.pinId} className="flex items-center gap-2 text-sm">
                  <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary text-[11px] font-semibold text-primary-foreground">
                    {i + 1}
                  </span>
                  <span className="min-w-0 flex-1 truncate">Stop: {stop.title}</span>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => onRemoveStop(stop.pinId)}
                    aria-label={`Remove ${stop.title} from the route`}
                    title="Remove from the route (the pin stays)"
                  >
                    <X />
                  </Button>
                </li>
              ))}
            </ol>
          )}

          {children}

          <details open className="group border-t pt-1">
            <summary className="cursor-pointer py-1 text-xs font-medium text-muted-foreground select-none">
              Turn-by-turn · {state.route.steps.length} steps
            </summary>
            <ol className="flex flex-col">
              {state.route.steps.map((step, i) => {
                const Icon = MANEUVER_ICON[step.maneuver];
                return (
                  <li key={i} className="flex items-start gap-2.5 py-1.5 text-sm">
                    <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="min-w-0 flex-1">{step.instruction}</span>
                    {step.distanceM > 0 && (
                      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                        {formatDistance(step.distanceM)}
                      </span>
                    )}
                  </li>
                );
              })}
            </ol>
          </details>

          <p className="text-[11px] text-muted-foreground">
            Route by {state.route.provider} · map data © OpenStreetMap contributors. Check road signs; routes
            can be out of date.
          </p>
        </>
      )}
    </section>
  );
}
