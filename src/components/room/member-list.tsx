"use client";

import { BatteryCharging, BatteryFull, BatteryLow, BatteryMedium, Crown, Navigation, UserMinus } from "lucide-react";
import { useState } from "react";
import { MemberAvatar } from "@/components/member-avatar";
import { etaText } from "@/components/pins/pin-details";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatAgo, freshness } from "@/lib/geo/freshness";
import type { MemberLocation } from "@/lib/locations";
import { removeMember, type MemberWithProfile } from "@/lib/rooms";
import { cn } from "@/lib/utils";
import { ConfirmDialog } from "./confirm-dialog";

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
  now: number;
  /** Show this member on the map. */
  onFocus: (userId: string) => void;
}) {
  const [removing, setRemoving] = useState<MemberWithProfile | null>(null);

  return (
    <section className="flex flex-col gap-2" aria-labelledby="members-heading">
      <h2 id="members-heading" className="px-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        Members · {members.length}
      </h2>
      <ul className="flex flex-col overflow-hidden rounded-2xl border bg-card">
        {members.map((member) => {
          const name = member.profile?.display_name ?? "Unknown";
          const isMe = member.user_id === currentUserId;
          const location = member.is_sharing ? locations[member.user_id] : undefined;
          const isOnline = isMe || online.has(member.user_id);
          const status = sharingStatus(member.is_sharing, location, now);

          const identity = (
            <>
              <span className="relative">
                <MemberAvatar
                  name={name}
                  color={member.profile?.avatar_color ?? "#64748b"}
                  className={cn("size-10 text-sm", status.live && "ring-2 ring-live ring-offset-2 ring-offset-card")}
                />
                <span
                  className={cn(
                    "absolute -right-0.5 -bottom-0.5 size-3 rounded-full border-2 border-background",
                    isOnline ? "bg-emerald-500" : "bg-muted-foreground/40",
                  )}
                  aria-label={isOnline ? "Online" : "Offline"}
                  role="img"
                />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 truncate text-sm font-medium">
                  {name}
                  {isMe && <span className="font-normal text-muted-foreground">(you)</span>}
                  {member.role === "owner" && <Crown className="size-3.5 text-amber-500" aria-label="Room owner" />}
                </span>
                <span className="flex flex-wrap items-center gap-x-1 text-xs text-muted-foreground [&>*]:whitespace-nowrap">
                  <span>{status.text}</span>
                  {member.is_sharing && approxUsers?.has(member.user_id) && <span>· approximate</span>}
                  {member.is_sharing && batteries[member.user_id] && (
                    <BatteryLevel {...batteries[member.user_id]} />
                  )}
                </span>
                {headingTo[member.user_id] && (
                  <span className="flex items-center gap-1 text-xs font-medium text-primary">
                    <Navigation className="size-3 shrink-0" aria-hidden />
                    <span className="truncate">
                      {headingTo[member.user_id].title} · {etaText(headingTo[member.user_id].arriveAt, now)}
                    </span>
                  </span>
                )}
              </span>
              {sosUsers?.has(member.user_id) && (
                <Badge className="rounded-full bg-red-600 text-white">SOS</Badge>
              )}
              {status.live && (
                <Badge className="rounded-full bg-live/15 text-[color-mix(in_oklch,var(--live),black_25%)] dark:text-live">
                  Live
                </Badge>
              )}
            </>
          );

          return (
            <li key={member.user_id} className="flex items-center gap-1 border-b px-2 last:border-b-0">
              {location ? (
                <button
                  type="button"
                  className="flex min-w-0 flex-1 items-center gap-3 rounded-xl px-1.5 py-2.5 text-left hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                  onClick={() => onFocus(member.user_id)}
                  title={`Show ${isMe ? "yourself" : name} on the map`}
                >
                  {identity}
                </button>
              ) : (
                <div className="flex min-w-0 flex-1 items-center gap-3 px-1.5 py-2.5">{identity}</div>
              )}
              {isOwner && !isMe && (
                <Button
                  variant="ghost"
                  size="icon-sm"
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

function sharingStatus(
  isSharing: boolean,
  location: MemberLocation | undefined,
  now: number,
): { text: string; live: boolean } {
  if (!isSharing) return { text: "Not sharing location", live: false };
  if (!location) return { text: "Sharing · finding location…", live: false };
  const ago = formatAgo(location.updatedAt, now);
  switch (freshness(location.updatedAt, now)) {
    case "live":
      return { text: `Updated ${ago}`, live: true };
    case "recent":
      return { text: `Updated ${ago}`, live: false };
    case "stale":
      return { text: `Last seen ${ago}`, live: false };
  }
}

function BatteryLevel({ level, charging }: { level: number; charging: boolean }) {
  const pct = Math.round(level * 100);
  const low = pct <= 15 && !charging;
  const Icon = charging ? BatteryCharging : pct <= 15 ? BatteryLow : pct <= 60 ? BatteryMedium : BatteryFull;
  return (
    <span
      className={cn("inline-flex items-center gap-0.5 tabular-nums", low && "font-medium text-red-600 dark:text-red-400")}
      title={`Battery ${pct}%${charging ? ", charging" : ""}`}
    >
      · <Icon className="size-3.5" aria-hidden />
      <span className="sr-only">Battery</span>
      {pct}%
    </span>
  );
}
