import { Globe, Lock, Navigation, Pencil, Route, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatDuration } from "@/lib/directions";
import { formatAgo } from "@/lib/geo/freshness";
import type { Pin } from "@/lib/pins";
import { PinIcon } from "./pin-icon";

/** Someone navigating to this pin who is sharing their ETA. */
export type OnTheWay = { userId: string; name: string; color: string; arriveAt: number };

/** Popup body for a pin. Actions appear only when the viewer may use them. */
export function PinDetails({
  pin,
  authorName,
  isMine,
  canDelete,
  onTheWay = [],
  now,
  onEdit,
  onDelete,
  onDirections,
}: {
  pin: Pin;
  authorName: string;
  isMine: boolean;
  canDelete: boolean;
  onTheWay?: OnTheWay[];
  now: number;
  onEdit: () => void;
  onDelete: () => void;
  onDirections: () => void;
}) {
  return (
    <div className="flex w-56 flex-col gap-2 text-foreground">
      <div className="flex items-start gap-2">
        <span
          className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full text-white"
          style={{ backgroundColor: pin.color }}
        >
          <PinIcon icon={pin.icon} className="size-3.5" />
        </span>
        <p className="min-w-0 text-sm leading-snug font-medium break-words">{pin.title}</p>
      </div>
      {pin.message && (
        <p className="text-sm break-words whitespace-pre-wrap text-foreground/90">{pin.message}</p>
      )}
      <p className="flex items-center gap-1 text-xs text-muted-foreground">
        {pin.visibility === "room" ? (
          <Globe className="size-3" aria-label="Shared with the room" />
        ) : (
          <Lock className="size-3" aria-label="Only you" />
        )}
        {isMine ? "You" : authorName} · {formatAgo(Date.parse(pin.created_at), now)}
        {pin.visibility === "private" && " · only you"}
      </p>
      {onTheWay.length > 0 && (
        <ul className="flex flex-col gap-1 rounded-lg bg-muted/70 px-2 py-1.5 text-xs" aria-label="On the way here">
          {onTheWay.map((p) => (
            <li key={p.userId} className="flex items-center gap-1.5">
              <Navigation className="size-3 shrink-0" style={{ color: p.color }} aria-hidden />
              <span className="min-w-0 flex-1 truncate font-medium">{p.name}</span>
              <span className="text-muted-foreground tabular-nums">{etaText(p.arriveAt, now)}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-1.5">
        <Button size="sm" onClick={onDirections}>
          <Route /> Directions
        </Button>
        {isMine && (
          <Button size="sm" variant="outline" onClick={onEdit}>
            <Pencil /> Edit
          </Button>
        )}
        {canDelete && (
          <Button size="sm" variant="outline" onClick={onDelete} className="text-destructive">
            <Trash2 /> {isMine ? "Delete" : "Remove"}
          </Button>
        )}
      </div>
    </div>
  );
}

/** "12 min away", or "arriving" in the last half-minute. */
export function etaText(arriveAt: number, now: number): string {
  const s = (arriveAt - now) / 1000;
  return s <= 30 ? "arriving" : `${formatDuration(s)} away`;
}
