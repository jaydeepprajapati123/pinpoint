import { initials } from "@/components/member-avatar";
import type { Freshness } from "@/lib/geo/freshness";
import { cn } from "@/lib/utils";

/** Moving slower than this (m/s, ~2 km/h) hides the heading arrow: GPS heading is noise at rest. */
const MIN_SPEED_FOR_HEADING = 0.6;

export function MemberMarker({
  name,
  color,
  isMe,
  heading,
  speed,
  freshness,
}: {
  name: string;
  color: string;
  isMe: boolean;
  heading: number | null;
  speed: number | null;
  freshness: Freshness;
}) {
  const showHeading = heading !== null && (speed ?? 0) >= MIN_SPEED_FOR_HEADING && freshness !== "stale";

  return (
    <span
      className={cn(
        "relative flex flex-col items-center transition-opacity",
        freshness === "recent" && "opacity-80",
        freshness === "stale" && "opacity-45 grayscale",
      )}
    >
      {showHeading && (
        <span aria-hidden className="absolute -inset-2.5" style={{ rotate: `${heading}deg` }}>
          <span
            className="absolute top-0 left-1/2 size-0 -translate-x-1/2 border-x-[6px] border-b-[9px] border-x-transparent"
            style={{ borderBottomColor: color }}
          />
        </span>
      )}
      {isMe && freshness === "live" && (
        <span aria-hidden className="absolute size-9 animate-ping rounded-full opacity-40" style={{ backgroundColor: color }} />
      )}
      <span
        className="relative flex size-9 items-center justify-center rounded-full border-2 border-white text-xs font-semibold text-white shadow-md"
        style={{ backgroundColor: color }}
      >
        {initials(name)}
      </span>
    </span>
  );
}
