import { initials } from "@/components/member-avatar";
import type { Freshness } from "@pinpoint/core/geo/freshness";
import { cn } from "@/lib/utils";

/** Moving slower than this (m/s, ~2 km/h) hides the heading arrow: GPS heading is noise at rest. */
const MIN_SPEED_FOR_HEADING = 0.6;
/** From this speed (m/s, ~8 km/h) the bubble shows a speed tag. */
const MIN_SPEED_FOR_TAG = 2.2;
/** At or below this battery level (0–1) the bubble shows a warning badge. */
const LOW_BATTERY = 0.2;

/**
 * A member on the map: a bubble in their colour with a status ring (green = live, grey = old,
 * pulsing red = SOS), a low-battery badge and a speed tag while they're moving.
 */
export function MemberMarker({
  name,
  color,
  isMe,
  heading,
  speed,
  freshness,
  battery,
  sos = false,
  approximate = false,
}: {
  name: string;
  color: string;
  isMe: boolean;
  heading: number | null;
  speed: number | null;
  freshness: Freshness;
  battery?: { level: number; charging: boolean };
  sos?: boolean;
  approximate?: boolean;
}) {
  const stale = freshness === "stale";
  const showHeading = heading !== null && (speed ?? 0) >= MIN_SPEED_FOR_HEADING && !stale;
  const kmh = !stale && speed !== null && speed >= MIN_SPEED_FOR_TAG ? Math.round(speed * 3.6) : null;
  const lowBattery = battery && !battery.charging && battery.level <= LOW_BATTERY ? Math.round(battery.level * 100) : null;
  const ring = sos ? "var(--sos)" : freshness === "live" ? "var(--live)" : "var(--stale)";

  return (
    <span className={cn("relative flex animate-marker-pop items-center justify-center", stale && !sos && "opacity-60 grayscale")}>
      {showHeading && (
        <span aria-hidden className="absolute -inset-3" style={{ rotate: `${heading}deg` }}>
          <span
            className="absolute top-0 left-1/2 size-0 -translate-x-1/2 border-x-[7px] border-b-[10px] border-x-transparent"
            style={{ borderBottomColor: color }}
          />
        </span>
      )}
      {isMe && freshness === "live" && !sos && (
        <span aria-hidden className="absolute size-12 animate-ping rounded-full opacity-30" style={{ backgroundColor: color }} />
      )}
      <span
        className={cn(
          "relative flex size-[46px] items-center justify-center rounded-full border-[3px] border-white text-[15px] font-bold tracking-tight text-white",
          sos && "animate-sos-ring",
          approximate && "outline-2 outline-offset-4 outline-dashed",
        )}
        style={{
          backgroundColor: color,
          outlineColor: approximate ? color : undefined,
          boxShadow: `0 0 0 3px ${ring}, 0 8px 16px -6px rgb(15 23 42 / 0.45)`,
        }}
      >
        {initials(name)}
      </span>
      {lowBattery !== null && (
        <span
          className="absolute -top-2 -right-3 rounded-full border-2 border-white bg-sos px-1.5 text-[10px] leading-4 font-bold text-white tabular-nums shadow"
          title={`Battery ${lowBattery}%`}
        >
          {lowBattery}%
        </span>
      )}
      {sos ? (
        <span className="absolute top-full mt-1.5 rounded-full bg-sos px-2 text-[10px] leading-[18px] font-bold whitespace-nowrap text-white shadow">
          SOS
        </span>
      ) : (
        kmh !== null && (
          <span className="absolute top-full mt-1.5 rounded-full bg-foreground px-2 text-[10px] leading-[18px] font-semibold whitespace-nowrap text-background tabular-nums shadow">
            {kmh} km/h
          </span>
        )
      )}
    </span>
  );
}

/** Several members close together on screen, shown as one bubble; tap to zoom in. */
export function ClusterMarker({ people }: { people: { name: string; color: string }[] }) {
  const shown = people.slice(0, 2);
  return (
    <span className="relative flex animate-marker-pop items-center">
      {shown.map((p, i) => (
        <span
          key={i}
          className={cn(
            "flex size-[42px] items-center justify-center rounded-full border-[3px] border-white text-sm font-bold text-white shadow-md",
            i > 0 && "-ml-4",
          )}
          style={{ backgroundColor: p.color, zIndex: shown.length - i }}
        >
          {initials(p.name)}
        </span>
      ))}
      {people.length > shown.length && (
        <span className="relative z-10 -ml-3 flex size-7 items-center justify-center self-end rounded-full border-2 border-white bg-foreground text-[11px] font-bold text-background shadow-md">
          +{people.length - shown.length}
        </span>
      )}
    </span>
  );
}
