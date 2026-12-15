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
  Navigation2,
  RefreshCw,
  RotateCcw,
  ListOrdered,
  Undo2,
  X,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { DirectionsState } from "@pinpoint/core/use-directions";
import { formatArrival, formatDistance, formatDuration } from "@pinpoint/core/directions";
import { TRAVEL_MODES, type Maneuver, type TravelMode } from "@pinpoint/core/routing/types";
import { cn } from "@/lib/utils";

const MODE_META: Record<TravelMode, { label: string; icon: LucideIcon }> = {
  car: { label: "Car", icon: Car },
  walk: { label: "Walk", icon: Footprints },
  bike: { label: "Bike", icon: Bike },
};

export const MANEUVER_ICON: Record<Maneuver, LucideIcon> = {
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
  onStart,
  inSheet = false,
  children,
}: {
  /** In the phone sheet the title, time and Start live in the sheet's always-visible header. */
  inSheet?: boolean;
  state: Exclude<DirectionsState, { status: "idle" }>;
  mode: TravelMode;
  now: number;
  onModeChange: (mode: TravelMode) => void;
  onRefresh: () => void;
  onClose: () => void;
  onRemoveStop: (pinId: string) => void;
  /** Begin turn-by-turn navigation. */
  onStart: () => void;
  /** Extra content under the summary (the stop finder). */
  children?: React.ReactNode;
}) {
  const busy = state.status === "locating" || state.status === "loading";
  const ref = useRef<HTMLElement>(null);
  const [showSteps, setShowSteps] = useState(false);

  // The side panel may be scrolled down (e.g. to the pin list); bring directions into view.
  const pinId = state.target.pinId;
  useEffect(() => {
    ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [pinId]);

  return (
    <section ref={ref} className="flex scroll-mt-2 flex-col gap-4" aria-label="Directions">
      <div className={cn("flex items-start gap-3", inSheet && "hidden")}>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Directions</p>
          <h2 className="text-lg leading-snug font-semibold tracking-tight break-words">
            To {state.target.title}
          </h2>
        </div>
        <Button
          variant="secondary"
          size="icon"
          className="size-9 shrink-0 rounded-full"
          onClick={onClose}
          aria-label="Close directions"
          title="Close directions"
        >
          <X />
        </Button>
      </div>

      <ModeChips mode={mode} onModeChange={onModeChange} />

      {busy && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
          <LoaderCircle className="size-4 animate-spin" aria-hidden />
          {state.status === "locating" ? "Finding your location…" : "Getting the route…"}
        </p>
      )}

      {state.status === "error" && (
        <div className="flex flex-col items-start gap-2 rounded-2xl bg-destructive/5 p-3" role="alert">
          <p className="text-sm text-destructive">{state.message}</p>
          <Button size="sm" variant="outline" className="rounded-full" onClick={onRefresh}>
            <RefreshCw /> Try again
          </Button>
        </div>
      )}

      {state.status === "ready" && (
        <>
          {!inSheet && (
            <RouteSummary durationS={state.route.durationS} distanceM={state.route.distanceM} now={now} onRefresh={onRefresh} />
          )}

          <div className="flex gap-2">
            {!inSheet && <StartButton onStart={onStart} className="flex-1" />}
            {inSheet && (
              <p className="flex-1 self-center text-sm text-muted-foreground">
                Arrive around {formatArrival(state.route.durationS, now)}
              </p>
            )}
            <Button
              variant="outline"
              className="h-11 rounded-full px-4"
              onClick={() => setShowSteps((v) => !v)}
              aria-expanded={showSteps}
            >
              <ListOrdered /> Steps
            </Button>
          </div>

          {state.stops.length > 0 && (
            <ol className="flex flex-col gap-1 rounded-2xl bg-muted/60 p-2" aria-label="Stops on the way">
              {state.stops.map((stop, i) => (
                <li key={stop.pinId} className="flex items-center gap-2 pl-1 text-sm">
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-violet-600 text-[11px] font-semibold text-white">
                    {i + 1}
                  </span>
                  <span className="min-w-0 flex-1 truncate">Stop: {stop.title}</span>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="rounded-full"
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

          {showSteps && (
            <ol className="flex flex-col rounded-2xl border p-1" aria-label="Turn-by-turn">
              {state.route.steps.map((step, i) => {
                const Icon = MANEUVER_ICON[step.maneuver];
                return (
                  <li key={i} className="flex items-start gap-3 rounded-xl px-2.5 py-2 text-sm">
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
          )}

          {children}

          <p className="text-[11px] text-muted-foreground">
            Route by {state.route.provider} · map data © OpenStreetMap contributors. Check road signs; routes
            can be out of date.
          </p>
        </>
      )}
    </section>
  );
}

export function ModeChips({ mode, onModeChange }: { mode: TravelMode; onModeChange: (mode: TravelMode) => void }) {
  return (
    <div className="flex gap-2" role="radiogroup" aria-label="Travel mode">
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
              "flex h-9 items-center justify-center gap-1.5 rounded-full border px-3.5 text-sm font-medium text-muted-foreground transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
              mode === m
                ? "border-transparent bg-accent text-accent-foreground"
                : "bg-card hover:bg-muted",
            )}
          >
            <Icon className="size-4" aria-hidden /> {label}
          </button>
        );
      })}
    </div>
  );
}

function RouteSummary({
  durationS,
  distanceM,
  now,
  onRefresh,
}: {
  durationS: number;
  distanceM: number;
  now: number;
  onRefresh?: () => void;
}) {
  return (
    <div className="flex items-end justify-between gap-2">
      <div className="min-w-0">
        <p className="text-[26px] leading-none font-bold tracking-tight text-live tabular-nums">
          {formatDuration(durationS)}{" "}
          <span className="text-base font-medium text-muted-foreground">({formatDistance(distanceM)})</span>
        </p>
        <p className="mt-1 text-sm text-muted-foreground">Arrive around {formatArrival(durationS, now)}</p>
      </div>
      {onRefresh && (
        <Button
          variant="ghost"
          size="icon-sm"
          className="rounded-full"
          onClick={onRefresh}
          aria-label="Update from my current location"
          title="Update from my current location"
        >
          <RefreshCw />
        </Button>
      )}
    </div>
  );
}

export function StartButton({ onStart, className }: { onStart: () => void; className?: string }) {
  return (
    <Button
      onClick={onStart}
      className={cn("h-11 rounded-full px-6 text-[15px] font-semibold shadow-md shadow-primary/25", className)}
    >
      <Navigation2 className="size-[18px] fill-current" /> Start
    </Button>
  );
}

/** One-line route summary for the collapsed sheet: time, distance and Start. */
export function DirectionsPeek({
  state,
  onStart,
  onClose,
}: {
  state: Exclude<DirectionsState, { status: "idle" }>;
  onStart: () => void;
  onClose: () => void;
}) {
  return (
    <div className="flex items-center gap-3">
      <div className="min-w-0 flex-1">
        {state.status === "ready" ? (
          <p className="truncate text-xl leading-tight font-bold tracking-tight text-live tabular-nums">
            {formatDuration(state.route.durationS)}{" "}
            <span className="text-sm font-medium text-muted-foreground">({formatDistance(state.route.distanceM)})</span>
          </p>
        ) : (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            {state.status === "error" ? (
              "Couldn't get the route"
            ) : (
              <>
                <LoaderCircle className="size-4 animate-spin" aria-hidden /> Getting the route…
              </>
            )}
          </p>
        )}
        <p className="truncate text-sm text-muted-foreground">To {state.target.title}</p>
      </div>
      {state.status === "ready" ? (
        <StartButton onStart={onStart} />
      ) : (
        <Button variant="secondary" size="icon" className="size-10 rounded-full" onClick={onClose} aria-label="Close directions">
          <X />
        </Button>
      )}
    </div>
  );
}
