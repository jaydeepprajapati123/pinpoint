"use client";

import { BatteryCharging, BatteryFull, BatteryLow, BatteryMedium, Crown, Navigation, UserMinus } from "lucide-react";
import { useState } from "react";
import { MemberAvatar } from "@/components/member-avatar";
import { etaText } from "@/components/pins/pin-details";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { distanceMeters, type LatLng } from "@pinpoint/core/geo/distance";
import { formatAgo, freshness } from "@pinpoint/core/geo/freshness";
import { formatDistance } from "@pinpoint/core/directions";
import type { MemberLocation } from "@pinpoint/core/locations";
import { removeMember, type MemberWithProfile } from "@pinpoint/core/rooms";
import { cn } from "@/lib/utils";
import { ConfirmDialog } from "./confirm-dialog";

/** Within this distance (m) of a pin, a member is shown as "At <pin>". */
const AT_PLACE_M = 150;

export function MemberList({
  roomId,
  members,
  currentUserId,
  isOwner,
  locations,
  online,
  headingTo = {},
  sosUsers,
  batteries = {},
  approxUsers,
  myPosition = null,
  places = [],
  now,
  onFocus,
}: {
  roomId: string;
  members: MemberWithProfile[];
  currentUserId: string;
  isOwner: boolean;
  locations: Record<string, MemberLocation>;
  online: ReadonlySet<string>;
  /** Where members sharing an ETA are heading, by user id. */
  headingTo?: Record<string, { title: string; arriveAt: number }>;
  /** Members with an active SOS. */
  sosUsers?: ReadonlySet<string>;
  /** Battery level of members whose browser reports it, while they share. */
  batteries?: Record<string, { level: number; charging: boolean }>;
  /** Members sharing a ~500 m approximate position. */
  approxUsers?: ReadonlySet<string>;
  /** Your position, to say how far away people are. */
  myPosition?: LatLng | null;
  /** Pins you can see, to say "At Café" when someone is there. */
  places?: { title: string; lat: number; lng: number }[];
  now: number;
  /** Show this member on the map. */
  onFocus: (userId: string) => void;
}) {
  const [removing, setRemoving] = useState<MemberWithProfile | null>(null);

  return (
    <section className="flex flex-col gap-2" aria-labelledby="members-heading">
      <h2 id="members-heading" className="px-1 text-[15px] font-semibold tracking-tight text-foreground">
        People · {members.length}
      </h2>
      <ul className="flex flex-col rounded-3xl bg-muted/60 py-1">
        {members.map((member) => {
          const name = member.profile?.display_name ?? "Unknown";
          const isMe = member.user_id === currentUserId;
          const location = member.is_sharing ? locations[member.user_id] : undefined;
          const isOnline = isMe || online.has(member.user_id);
          const sos = sosUsers?.has(member.user_id) ?? false;
          const fresh = location ? freshness(location.updatedAt, now) : null;
          const approx = member.is_sharing && (approxUsers?.has(member.user_id) ?? false);
          const where = whereText({ isMe, sharing: member.is_sharing, location, myPosition, places, approx });
          const heading = headingTo[member.user_id];
          const battery = member.is_sharing ? batteries[member.user_id] : undefined;

          const identity = (
            <>
              <span className="relative">
                <MemberAvatar
                  name={name}
                  color={member.profile?.avatar_color ?? "#64748b"}
                  className={cn(
                    "size-10 text-sm ring-offset-2 ring-offset-muted",
                    sos ? "ring-[2.5px] ring-sos" : fresh === "live" && "ring-[2.5px] ring-live",
                    fresh === "stale" && "opacity-60 grayscale",
                  )}
                />
                <span
                  className={cn(
                    "absolute -right-0.5 -bottom-0.5 size-3 rounded-full border-2 border-muted",
                    isOnline ? "bg-live" : "bg-stale",
                  )}
                  aria-label={isOnline ? "Online" : "Offline"}
                  role="img"
                />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 truncate text-[15px] font-semibold tracking-tight">
                  <span className="truncate">{name}</span>
                  {isMe && <span className="font-normal text-muted-foreground">(you)</span>}
                  {member.role === "owner" && <Crown className="size-3.5 shrink-0 text-amber-500" aria-label="Room owner" />}
                </span>
                {heading ? (
                  <span className="flex items-center gap-1 text-xs font-medium text-primary">
                    <Navigation className="size-3 shrink-0" aria-hidden />
                    <span className="truncate">
                      {heading.title} · {etaText(heading.arriveAt, now)}
                    </span>
                  </span>
                ) : (
                  <span className="block truncate text-xs text-muted-foreground">{where}</span>
                )}
              </span>
              <span className="flex shrink-0 flex-col items-end gap-0.5 text-xs">
                {sos ? (
                  <Badge className="rounded-full bg-sos text-white">SOS</Badge>
                ) : (
                  <FreshnessLabel sharing={member.is_sharing} location={location} now={now} />
                )}
                {battery && <BatteryLevel {...battery} />}
              </span>
            </>
          );

          return (
            <li key={member.user_id} className="flex items-center gap-1 px-1">
              {location ? (
                <button
                  type="button"
                  className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl px-2 py-2.5 text-left transition-colors hover:bg-card focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                  onClick={() => onFocus(member.user_id)}
                  title={`Show ${isMe ? "yourself" : name} on the map`}
                >
                  {identity}
                </button>
              ) : (
                <div className="flex min-w-0 flex-1 items-center gap-3 px-2 py-2.5">{identity}</div>
              )}
              {isOwner && !isMe && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="rounded-full text-muted-foreground"
                  onClick={() => setRemoving(member)}
                  aria-label={`Remove ${name}`}
                  title={`Remove ${name}`}
                >
                  <UserMinus />
                </Button>
              )}
            </li>
          );
        })}
      </ul>

      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={`Remove ${removing?.profile?.display_name ?? "member"}?`}
        description="They'll lose access right away. They can rejoin if they still have the code, so regenerate it if you need to keep them out."
        confirmLabel="Remove"
        destructive
        onConfirm={async () => {
          if (removing) await removeMember(roomId, removing.user_id);
        }}
      />
    </section>
  );
}

/** "At Café Mambo", "2.1 km away", "Not sharing location"… */
function whereText({
  isMe,
  sharing,
  location,
  myPosition,
  places,
  approx,
}: {
  isMe: boolean;
  sharing: boolean;
  location: MemberLocation | undefined;
  myPosition: LatLng | null;
  places: { title: string; lat: number; lng: number }[];
  approx: boolean;
}): string {
  if (!sharing) return "Not sharing location";
  if (!location) return "Finding location…";
  const suffix = approx ? " · approximate" : "";
  if (!approx) {
    let nearest: { title: string; d: number } | null = null;
    for (const p of places) {
      const d = distanceMeters(location, p);
      if (d <= AT_PLACE_M && (!nearest || d < nearest.d)) nearest = { title: p.title, d };
    }
    if (nearest) return `At ${nearest.title}`;
  }
  if (isMe) return `Sharing your location${suffix}`;
  if (myPosition) return `${formatDistance(distanceMeters(myPosition, location))} away${suffix}`;
  return `On the map${suffix}`;
}

function FreshnessLabel({ sharing, location, now }: { sharing: boolean; location: MemberLocation | undefined; now: number }) {
  if (!sharing || !location) return null;
  if (freshness(location.updatedAt, now) === "live") {
    return (
      <span className="flex items-center gap-1 font-semibold text-[color-mix(in_oklch,var(--live),black_22%)] dark:text-live">
        <span className="size-1.5 animate-pulse rounded-full bg-live" aria-hidden />
        Live
      </span>
    );
  }
  return <span className="whitespace-nowrap text-muted-foreground">{formatAgo(location.updatedAt, now)}</span>;
}

function BatteryLevel({ level, charging }: { level: number; charging: boolean }) {
  const pct = Math.round(level * 100);
  const low = pct <= 15 && !charging;
  const Icon = charging ? BatteryCharging : pct <= 15 ? BatteryLow : pct <= 60 ? BatteryMedium : BatteryFull;
  return (
    <span
      className={cn("inline-flex items-center gap-0.5 text-muted-foreground tabular-nums", low && "font-semibold text-sos")}
      title={`Battery ${pct}%${charging ? ", charging" : ""}`}
    >
      <Icon className="size-3.5" aria-hidden />
      <span className="sr-only">Battery</span>
      {pct}%
    </span>
  );
}
