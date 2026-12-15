import { Lock } from "lucide-react";
import type { Pin } from "@pinpoint/core/pins";
import { PinIcon } from "./pin-icon";

export function PinList({
  pins,
  currentUserId,
  authorName,
  onFocus,
}: {
  pins: Pin[];
  currentUserId: string;
  authorName: (userId: string) => string;
  /** Show this pin on the map. */
  onFocus: (pinId: string) => void;
}) {
  return (
    <section className="flex flex-col gap-2" aria-labelledby="pins-heading">
      <h2 id="pins-heading" className="px-1 text-[15px] font-semibold tracking-tight text-foreground">
        Pins · {pins.length}
      </h2>
      {pins.length === 0 ? (
        <p className="rounded-2xl border border-dashed px-3 py-3 text-sm text-muted-foreground">
          Right-click or long-press the map, or use <span className="font-medium">Add pin</span>, to mark a place.
        </p>
      ) : (
        <ul className="flex flex-col overflow-hidden rounded-3xl bg-muted/60 py-1">
          {pins.map((pin) => (
            <li key={pin.id} className="px-1">
              <button
                type="button"
                onClick={() => onFocus(pin.id)}
                className="flex w-full items-center gap-3 rounded-2xl px-1.5 py-2.5 text-left hover:bg-card focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                title="Show on the map"
              >
                <span
                  className="flex size-10 shrink-0 items-center justify-center rounded-full text-white shadow-sm"
                  style={{ backgroundColor: pin.color }}
                >
                  <PinIcon icon={pin.icon} className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{pin.title}</span>
                  <span className="flex items-center gap-1 truncate text-xs text-muted-foreground">
                    {pin.visibility === "private" && <Lock className="size-3 shrink-0" aria-label="Only you" />}
                    {pin.owner_id === currentUserId ? "You" : authorName(pin.owner_id)}
                    {pin.message && ` · ${pin.message}`}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
