"use client";

import {
  CarFront,
  ChevronUp,
  Clock,
  Fuel,
  Flag,
  LoaderCircle,
  LocateFixed,
  Map as MapIcon,
  Navigation2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { initials } from "@/components/member-avatar";
import { MANEUVER_ICON } from "@/components/directions/directions-panel";
import { Button } from "@/components/ui/button";
import type { NavigationView } from "@/hooks/use-navigation";
import { formatArrival, formatDistance, formatDuration } from "@pinpoint/core/directions";
import { formatStepDistance } from "@pinpoint/core/navigation/progress";
import type { Route } from "@pinpoint/core/routing/types";
import { cn } from "@/lib/utils";

/** Height of the footer card, so the map keeps the puck above it. */
export const NAV_FOOTER_HEIGHT = 176;

/** Where you are in a convoy: following its leader, or leading it. */
export type ConvoyStatus = {
  role: "following" | "leading";
  /** The leader (following) or the furthest-behind member (leading). */
  other: { name: string; color: string } | null;
  /** Metres between you and `other` along the route; positive = they're ahead of you. */
  gapM: number | null;
};

/** One-tap updates sent to the room's chat while you drive. */
const QUICK_REPORTS = [
  { label: "Fuel stop", text: "Stopping for fuel", Icon: Fuel },
  { label: "Running late", text: "Running late, go ahead without me", Icon: Clock },
  { label: "Almost there", text: "Almost there", Icon: CarFront },
] as const;

/**
 * Turn-by-turn screen over the map, laid out like a sat-nav: the next maneuver in a banner at the
 * top, time / distance / arrival at the bottom, and exit, overview, mute and re-center controls.
 */
export function NavigationOverlay({
  view,
  route,
  destinationTitle,
  now,
  following,
  muted,
  sharingEta = false,
  convoy = null,
  onQuickReport,
  sos,
  onToggleMute,
  onRecenter,
  onOverview,
  onExit,
}: {
  view: NavigationView;
  route: Route;
  destinationTitle: string;
  now: number;
  following: boolean;
  muted: boolean;
  /** Your ETA is visible to the room. */
  sharingEta?: boolean;
  convoy?: ConvoyStatus | null;
  /** Sends a quick update to the room; omitted when chat isn't available. */
  onQuickReport?: (text: string) => Promise<void>;
  /** The SOS control. */
  sos?: ReactNode;
  onToggleMute: () => void;
  onRecenter: () => void;
  onOverview: () => void;
  onExit: () => void;
}) {
  const [stepsOpen, setStepsOpen] = useState(false);
  const [sending, setSending] = useState<string | null>(null);
  const { progress } = view;

  if (view.status === "arrived") {
    return (
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="pointer-events-auto flex w-full max-w-md flex-col items-center gap-3 rounded-3xl bg-card p-5 text-center shadow-2xl animate-in slide-in-from-bottom-6 fade-in">
          <span className="flex size-14 items-center justify-center rounded-full bg-nav text-nav-foreground">
            <Flag className="size-7" />
          </span>
          <div>
            <p className="text-xl font-semibold tracking-tight">You&apos;ve arrived</p>
            <p className="text-sm text-muted-foreground">{destinationTitle}</p>
          </div>
          <Button size="lg" className="h-11 w-full rounded-full text-base" onClick={onExit}>
            Done
          </Button>
        </div>
      </div>
    );
  }

  const Icon = progress ? MANEUVER_ICON[progress.step.maneuver] : Navigation2;
  const ThenIcon = progress?.thenStep ? MANEUVER_ICON[progress.thenStep.maneuver] : null;
  const arrival = progress ? formatArrival(progress.remainingS, now) : null;

  return (
    <>
      {/* Next maneuver */}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-40 flex flex-col items-stretch gap-0 px-2 pt-[max(0.5rem,env(safe-area-inset-top))] md:items-start md:px-4">
        <div
          className="pointer-events-auto flex items-center gap-3 rounded-[26px] bg-nav px-4 py-4 text-nav-foreground shadow-xl md:w-[26rem]"
          role="status"
          aria-live="polite"
          aria-label="Next direction"
        >
          {view.status === "waiting" || !progress ? (
            <>
              <LoaderCircle className="size-9 shrink-0 animate-spin opacity-90" aria-hidden />
              <p className="text-lg leading-snug font-semibold">{view.error ?? "Finding your location…"}</p>
            </>
          ) : view.rerouting ? (
            <>
              <LoaderCircle className="size-9 shrink-0 animate-spin opacity-90" aria-hidden />
              <p className="text-lg leading-snug font-semibold">Rerouting…</p>
            </>
          ) : (
            <>
              <Icon className="size-14 shrink-0" strokeWidth={2.6} aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block text-[38px] leading-none font-black tracking-tight tabular-nums">
                  {formatStepDistance(progress.distanceToStepM)}
                </span>
                <span className="mt-1 block text-[17px] leading-snug font-semibold text-balance">
                  {progress.step.instruction}
                </span>
              </span>
            </>
          )}
        </div>
        {ThenIcon && progress?.thenStep && !view.rerouting && (
          <div className="pointer-events-auto mx-3 -mt-1 flex w-fit items-center gap-2 rounded-b-xl bg-[color-mix(in_oklch,var(--nav),black_25%)] px-3 pt-2 pb-1.5 text-sm font-medium text-nav-foreground shadow-lg">
            Then <ThenIcon className="size-4" strokeWidth={2.6} aria-hidden />
          </div>
        )}
        {convoy && <ConvoyStrip convoy={convoy} />}
        {view.offRoute && !view.rerouting && progress && (
          <p className="pointer-events-auto mx-3 mt-2 w-fit rounded-full bg-amber-500 px-3 py-1 text-xs font-semibold text-white shadow">
            Off route
          </p>
        )}
      </div>

      {/* Right-hand controls */}
      <div className="pointer-events-none fixed right-3 z-40 flex flex-col gap-2.5" style={{ bottom: NAV_FOOTER_HEIGHT + 20 }}>
        <RoundButton label={muted ? "Unmute voice guidance" : "Mute voice guidance"} onClick={onToggleMute}>
          {muted ? <VolumeX className="size-5" /> : <Volume2 className="size-5" />}
        </RoundButton>
        <RoundButton label="Route overview" onClick={onOverview}>
          <MapIcon className="size-5" />
        </RoundButton>
      </div>

      {/* Speed and re-center */}
      <div
        className="pointer-events-none fixed left-3 z-40 flex items-end gap-2.5"
        style={{ bottom: NAV_FOOTER_HEIGHT + 20 }}
      >
        {view.speedKmh !== null && (
          <span className="map-glass flex size-14 flex-col items-center justify-center rounded-full leading-none">
            <span className="text-lg font-bold tabular-nums">{view.speedKmh}</span>
            <span className="text-[10px] text-muted-foreground">km/h</span>
          </span>
        )}
        {!following && (
          <button
            type="button"
            onClick={onRecenter}
            className="map-glass pointer-events-auto flex h-12 items-center gap-2 rounded-full px-4 text-sm font-semibold text-primary animate-in fade-in zoom-in-95"
          >
            <LocateFixed className="size-5" /> Re-center
          </button>
        )}
      </div>

      {/* Trip summary */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center md:justify-start md:px-4 md:pb-4">
        <div
          className={cn(
            "pointer-events-auto flex w-full flex-col rounded-t-[28px] bg-card shadow-[0_-8px_32px_-8px_rgb(15_23_42/0.3)] md:w-[26rem] md:rounded-3xl",
          )}
        >
          <div
            className="flex flex-col gap-3 px-3 pt-3 pb-[max(0.9rem,env(safe-area-inset-bottom))]"
            style={{ minHeight: NAV_FOOTER_HEIGHT - 8 }}
          >
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="icon"
                className="size-12 shrink-0 rounded-full"
                onClick={onExit}
                aria-label="Exit navigation"
                title="Exit navigation"
              >
                <X className="size-6" />
              </Button>
              <button
                type="button"
                className="grid min-w-0 flex-1 grid-cols-3 items-end text-center"
                onClick={() => setStepsOpen((v) => !v)}
                aria-expanded={stepsOpen}
                aria-label="Show all steps"
              >
                {progress ? (
                  <>
                    <Stat value={arrival ?? ""} label={sharingEta ? "arrival · shared" : "arrival"} strong />
                    <Stat value={formatDistance(progress.remainingM)} label="left" />
                    <Stat value={formatDuration(progress.remainingS)} label="to go" />
                  </>
                ) : (
                  <p className="col-span-3 text-sm text-muted-foreground">Starting navigation…</p>
                )}
              </button>
              <Button
                variant="secondary"
                size="icon"
                className="size-12 shrink-0 rounded-full"
                onClick={() => setStepsOpen((v) => !v)}
                aria-label={stepsOpen ? "Hide steps" : "Show all steps"}
              >
                <ChevronUp className={cn("size-6 transition-transform", stepsOpen && "rotate-180")} />
              </Button>
            </div>
            {(onQuickReport || sos) && (
              <div className="flex gap-2" role="group" aria-label="Quick updates to the room">
                {onQuickReport &&
                  QUICK_REPORTS.map(({ label, text, Icon: ReportIcon }) => (
                    <button
                      key={label}
                      type="button"
                      disabled={sending !== null}
                      onClick={() => {
                        setSending(label);
                        onQuickReport(text).finally(() => setSending(null));
                      }}
                      className="flex h-12 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-2xl bg-secondary px-2 text-[13px] font-semibold text-secondary-foreground transition-transform duration-200 ease-spring active:scale-95 disabled:opacity-60"
                    >
                      {sending === label ? (
                        <LoaderCircle className="size-4 shrink-0 animate-spin" aria-hidden />
                      ) : (
                        <ReportIcon className="size-4 shrink-0" aria-hidden />
                      )}
                      <span className="truncate">{label}</span>
                    </button>
                  ))}
                {sos}
              </div>
            )}
          </div>
          {stepsOpen && <StepList route={route} currentIndex={progress?.stepIndex ?? 0} />}
        </div>
      </div>
    </>
  );
}

function StepList({ route, currentIndex }: { route: Route; currentIndex: number }) {
  return (
    <ol className="max-h-[45dvh] overflow-y-auto border-t px-2 py-2 md:max-h-[50dvh]" aria-label="Steps">
      {route.steps.map((step, i) => {
        if (i < currentIndex) return null;
        const Icon = MANEUVER_ICON[step.maneuver];
        return (
          <li
            key={i}
            className={cn(
              "flex items-start gap-3 rounded-xl px-2 py-2.5 text-sm",
              i === currentIndex && "bg-accent text-accent-foreground",
            )}
          >
            <Icon className="mt-0.5 size-5 shrink-0" aria-hidden />
            <span className="min-w-0 flex-1">{step.instruction}</span>
            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
              {step.distanceM > 0 ? formatDistance(step.distanceM) : ""}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function RoundButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="map-glass pointer-events-auto flex size-12 items-center justify-center rounded-full hover:bg-muted active:scale-95"
    >
      {children}
    </button>
  );
}

function Stat({ value, label, strong = false }: { value: string; label: string; strong?: boolean }) {
  return (
    <span className="flex min-w-0 flex-col">
      <span
        className={cn(
          "truncate leading-tight font-bold tracking-tight tabular-nums",
          strong ? "text-2xl text-live" : "text-lg",
        )}
      >
        {value}
      </span>
      <span className="truncate text-xs text-muted-foreground">{label}</span>
    </span>
  );
}

/** "Following Arjun · 1.2 km ahead", with a meter of the gap. */
function ConvoyStrip({ convoy }: { convoy: ConvoyStatus }) {
  const { role, other, gapM } = convoy;
  const gap = gapM === null ? null : Math.abs(gapM);
  const together = gap !== null && gap < 150;
  const text =
    role === "following"
      ? !other
        ? "Following the convoy"
        : gap === null
          ? `Following ${other.name}`
          : together
            ? `With ${other.name}`
            : `${other.name} is ${formatDistance(gap)} ${gapM! > 0 ? "ahead" : "behind"}`
      : !other
        ? "Leading · no one following yet"
        : gap === null || together
          ? "Leading · everyone is with you"
          : `Leading · ${other.name} is ${formatDistance(gap)} behind`;
  // Gap drawn on a 5 km scale, never quite touching either end.
  const at = gap === null ? 0.5 : 0.12 + 0.76 * Math.min(1, gap / 5000);

  return (
    <div className="pointer-events-auto mx-1 mt-2 rounded-2xl bg-card/95 px-3.5 py-2.5 shadow-lg backdrop-blur md:mx-0 md:w-[26rem]" role="status">
      <p className="text-sm font-semibold">{text}</p>
      {other && (
        <div className="relative mt-2 h-5" aria-hidden>
          <span className="absolute inset-x-1 top-1/2 h-1 -translate-y-1/2 rounded-full bg-muted" />
          <span
            className="absolute top-1/2 left-1 h-1 -translate-y-1/2 rounded-full bg-route"
            style={{ width: `calc(${at * 100}% - 0.25rem)` }}
          />
          <span
            className="absolute top-1/2 size-3.5 -translate-y-1/2 rounded-full border-2 border-white bg-route shadow"
            style={role === "following" ? { left: 0 } : { left: `calc(${at * 100}% - 7px)` }}
          />
          <span
            className="absolute top-1/2 flex size-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white text-[9px] font-bold text-white shadow"
            style={{ left: role === "following" ? `${at * 100}%` : "12px", backgroundColor: other.color }}
          >
            {initials(other.name)}
          </span>
        </div>
      )}
    </div>
  );
}
