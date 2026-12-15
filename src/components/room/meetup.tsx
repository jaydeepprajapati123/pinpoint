"use client";

import { Check, CornerUpRight, Eye, EyeOff, Loader2, MapPin, RefreshCw, Users, Vote, X } from "lucide-react";
import { MemberAvatar } from "@/components/member-avatar";
import { ModeChips } from "@/components/directions/directions-panel";
import { PinIcon } from "@/components/pins/pin-icon";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { RoomTrip, TripPerson } from "@/hooks/use-meetup-trips";
import { formatArrival, formatDistance, formatDuration } from "@pinpoint/core/directions";
import { distanceMeters } from "@pinpoint/core/geo/distance";
import type { Pin } from "@pinpoint/core/pins";
import { tallyPoll, type Poll } from "@pinpoint/core/polls";
import type { TravelMode } from "@pinpoint/core/routing/types";
import { cn } from "@/lib/utils";

type Who = (userId: string) => { name: string; color: string };

const voteCount = (poll: Poll, memberCount: number) => `${poll.votes.length} of ${memberCount} voted`;

/** Pops up for the whole room when someone asks where to meet: vote for one of the suggested places. */
export function MeetupDialog({
  open,
  onOpenChange,
  poll,
  pins,
  people,
  memberCount,
  everyoneVoted,
  currentUserId,
  canManage,
  busy,
  who,
  onVote,
  onDecide,
  onCancel,
  onShow,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  poll: Poll;
  pins: Pin[];
  /** Everyone on the map. */
  people: TripPerson[];
  memberCount: number;
  everyoneVoted: boolean;
  currentUserId: string;
  /** You asked, or own the room: you can end the vote or call it off. */
  canManage: boolean;
  busy: string | null;
  who: Who;
  onVote: (pinId: string) => void;
  onDecide: () => void;
  onCancel: () => void;
  onShow: (pinId: string) => void;
}) {
  const options = tallyPoll(poll, currentUserId, new Set(pins.map((p) => p.id)));
  const total = options.reduce((sum, o) => sum + o.votes, 0);
  const voted = options.some((o) => o.mine);
  const asker = poll.owner_id === currentUserId ? "You" : who(poll.owner_id).name;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto rounded-3xl sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="pr-8 text-lg">{poll.question}</DialogTitle>
          <DialogDescription>
            {asker} suggested these places. {voteCount(poll, memberCount)}.
          </DialogDescription>
        </DialogHeader>

        <ul className="flex min-w-0 flex-col gap-2">
          {options.map((o) => {
            const pin = pins.find((p) => p.id === o.pinId);
            if (!pin) return null;
            return (
              <li key={o.pinId} className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-pressed={o.mine}
                  aria-label={`${o.mine ? "Remove your vote for" : "Vote for"} ${pin.title}, ${o.votes} ${o.votes === 1 ? "vote" : "votes"}`}
                  disabled={busy !== null}
                  onClick={() => onVote(o.pinId)}
                  className={cn(
                    "relative flex min-h-14 min-w-0 flex-1 items-center gap-3 overflow-hidden rounded-2xl border px-3 py-2 text-left transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                    o.mine ? "border-primary" : "hover:bg-muted/60",
                  )}
                >
                  <span
                    className={cn("absolute inset-y-0 left-0 transition-[width]", o.mine ? "bg-primary/15" : "bg-muted")}
                    style={{ width: `${total > 0 ? (o.votes / total) * 100 : 0}%` }}
                    aria-hidden
                  />
                  <span
                    className="relative flex size-8 shrink-0 items-center justify-center rounded-full text-white"
                    style={{ backgroundColor: pin.color }}
                  >
                    <PinIcon icon={pin.icon} className="size-4" />
                  </span>
                  <span className="relative min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{pin.title}</span>
                    <span className="line-clamp-2 text-xs text-muted-foreground">
                      {howFar(pin, people, currentUserId, who) ?? pin.message}
                    </span>
                  </span>
                  <span className="relative flex shrink-0 items-center gap-1.5">
                    <span className="flex -space-x-1.5">
                      {o.voters.slice(0, 3).map((id) => (
                        <MemberAvatar key={id} {...who(id)} className="size-6 text-[9px] ring-2 ring-popover" />
                      ))}
                    </span>
                    {busy === o.pinId ? (
                      <Loader2 className="size-4 animate-spin" aria-hidden />
                    ) : (
                      <span className="min-w-3 text-center text-sm font-semibold tabular-nums">{o.votes}</span>
                    )}
                    {o.mine && <Check className="size-4 text-primary" aria-hidden />}
                  </span>
                </button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="shrink-0 rounded-full"
                  onClick={() => onShow(o.pinId)}
                  aria-label={`Show ${pin.title} on the map`}
                  title="Show on map"
                >
                  <MapPin />
                </Button>
              </li>
            );
          })}
        </ul>

        <p className="text-xs text-muted-foreground" role="status">
          {everyoneVoted
            ? "Everyone has voted. Picking the winner…"
            : canManage
              ? "The vote ends when everyone has voted, or when you end it. Ties go to the fairer place."
              : "You can change your vote until the vote ends. Ties go to the fairer place."}
        </p>

        <DialogFooter className="rounded-b-3xl">
          {canManage && (
            <Button variant="ghost" className="text-destructive sm:mr-auto" onClick={onCancel} disabled={busy !== null}>
              Call it off
            </Button>
          )}
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {voted ? "Close" : "Vote later"}
          </Button>
          {canManage && (
            <Button onClick={onDecide} disabled={busy !== null || total === 0}>
              {busy === "decide" && <Loader2 className="animate-spin" />} End vote
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** "1.2 km from you · farthest: Bob, 3.4 km", as the crow flies. */
function howFar(pin: Pin, people: TripPerson[], currentUserId: string, who: Who): string | null {
  const distances = people
    .map((p) => ({ userId: p.userId, m: distanceMeters(p, pin) }))
    .sort((a, b) => b.m - a.m);
  const mine = distances.find((d) => d.userId === currentUserId);
  const farthest = distances[0];
  const parts = [
    mine && `${formatDistance(mine.m)} from you`,
    farthest && farthest !== mine && `farthest: ${who(farthest.userId).name}, ${formatDistance(farthest.m)}`,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : null;
}

/** Over the map while a vote is running and its popup is closed. */
export function MeetupVoteBanner({ poll, memberCount, onOpen }: { poll: Poll; memberCount: number; onOpen: () => void }) {
  return (
    <div
      className="map-glass pointer-events-auto flex max-w-md items-center gap-2 rounded-2xl py-1.5 pr-1.5 pl-3.5 text-sm animate-in fade-in slide-in-from-top-2"
      role="status"
    >
      <Vote className="size-4 shrink-0 text-primary" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="font-semibold">Meetup vote</span> · {voteCount(poll, memberCount)}
      </span>
      <Button size="sm" className="shrink-0 rounded-full" onClick={onOpen}>
        Open vote
      </Button>
    </div>
  );
}

/** The chosen place with everyone's trip, shared ones first. */
export function MeetupPlan({
  place,
  trips,
  missing,
  sharingChecked,
  notOnMap,
  loading,
  error,
  mode,
  now,
  currentUserId,
  canManage,
  busy,
  showPaths,
  who,
  onModeChange,
  onRefresh,
  onTogglePaths,
  onDirections,
  onEnd,
}: {
  place: Pin;
  trips: RoomTrip[] | null;
  missing: string[];
  sharingChecked: boolean;
  /** Members without a position, so without a trip. */
  notOnMap: string[];
  loading: boolean;
  error: string | null;
  mode: TravelMode;
  now: number;
  currentUserId: string;
  canManage: boolean;
  busy: boolean;
  showPaths: boolean;
  who: Who;
  onModeChange: (mode: TravelMode) => void;
  onRefresh: () => void;
  onTogglePaths: () => void;
  /** Directions for you, picking up these people on the way. */
  onDirections: (pickUps: string[]) => void;
  onEnd: () => void;
}) {
  const name = (id: string) => (id === currentUserId ? "You" : who(id).name);
  const sorted = trips && [...trips].sort((a, b) => b.userIds.length - a.userIds.length || a.durationS - b.durationS);
  const myTrip = trips?.find((t) => t.userIds.includes(currentUserId));
  const pickUps = myTrip?.userIds[0] === currentUserId ? myTrip.userIds.slice(1) : [];

  return (
    <section className="flex flex-col gap-2" aria-labelledby="meetup-heading">
      <div className="flex items-center justify-between gap-2 px-1">
        <h2 id="meetup-heading" className="flex min-w-0 items-center gap-1.5 text-[15px] font-semibold tracking-tight">
          <Users className="size-4 shrink-0 text-primary" aria-hidden />
          <span className="truncate">Meeting at {place.title}</span>
        </h2>
        {canManage && (
          <Button
            variant="ghost"
            size="sm"
            className="h-7 shrink-0 rounded-full text-xs"
            onClick={onEnd}
            disabled={busy}
            title="End the meetup for everyone (the pin stays)"
          >
            <X /> End
          </Button>
        )}
      </div>

      <div className="flex flex-col gap-3 rounded-3xl bg-muted/60 p-3">
        {showPaths && (
          <>
            <ModeChips mode={mode} onModeChange={onModeChange} />

            {loading && !trips && (
              <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
                <Loader2 className="size-4 animate-spin" aria-hidden /> Finding everyone&apos;s way there…
              </p>
            )}
            {error && !loading && (
              <p className="text-sm text-destructive" role="alert">
                {error}
              </p>
            )}

            {sorted && (
              <ul className="flex flex-col divide-y" aria-label="Everyone's trip">
                {sorted.map((trip) => (
                  <li key={trip.userIds.join()} className="flex items-start gap-2.5 py-2 first:pt-0 last:pb-0">
                    <span className="flex shrink-0 -space-x-2">
                      {trip.userIds.map((id) => (
                        <MemberAvatar key={id} {...who(id)} className="size-7 text-[10px] ring-2 ring-card" />
                      ))}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium break-words">
                        {trip.userIds.map(name).join(" + ")}
                        {trip.userIds.length > 1 && (
                          <span className="ml-1.5 rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap text-primary">
                            Go together
                          </span>
                        )}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {formatDuration(trip.durationS)} · {formatDistance(trip.distanceM)} · arrives{" "}
                        {formatArrival(trip.durationS, now)}
                      </span>
                      {trip.userIds.length > 1 && (
                        <span className="block text-xs text-muted-foreground">
                          {togetherText(trip, currentUserId, name)}
                        </span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {!sharingChecked && !loading && (
              <p className="text-xs text-muted-foreground">
                Couldn&apos;t check who can go together right now. Update the paths in a minute to try again.
              </p>
            )}
            {missing.length > 0 && (
              <p className="text-xs text-muted-foreground">
                No route found for {missing.map((id) => (id === currentUserId ? "you" : who(id).name)).join(", ")}.
              </p>
            )}
          </>
        )}

        {notOnMap.length > 0 && (
          <p className="text-xs text-muted-foreground">
            {notOnMap.includes(currentUserId)
              ? "Turn on Share my location to add your way there."
              : `Not sharing their location: ${notOnMap.map((id) => who(id).name).join(", ")}.`}
          </p>
        )}

        <div className="flex flex-wrap gap-1.5">
          <Button size="sm" className="max-w-full rounded-full" onClick={() => onDirections(pickUps)}>
            <CornerUpRight />
            <span className="truncate">
              {pickUps.length > 0 ? `Directions via ${pickUps.map((id) => who(id).name).join(", ")}` : "Directions"}
            </span>
          </Button>
          <Button size="sm" variant="outline" className="rounded-full" onClick={onTogglePaths}>
            {showPaths ? <EyeOff /> : <Eye />} {showPaths ? "Hide paths" : "Show paths"}
          </Button>
          {showPaths && (
            <Button
              size="icon-sm"
              variant="ghost"
              className="rounded-full"
              onClick={onRefresh}
              disabled={loading}
              aria-label="Update everyone's path"
              title="Update everyone's path"
            >
              <RefreshCw className={cn(loading && "animate-spin")} />
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}

/** "Alice sets off first and meets you after 3 min." */
function togetherText(trip: RoomTrip, currentUserId: string, name: (id: string) => string): string {
  const [first, ...rest] = trip.userIds;
  let elapsedS = 0;
  const joins = rest.map((id, i) => {
    elapsedS += trip.legs[i]?.durationS ?? 0;
    const after = elapsedS < 30 ? "right away" : `after ${formatDuration(elapsedS)}`;
    return `${id === currentUserId ? "you" : name(id)} ${after}`;
  });
  const iGoFirst = first === currentUserId;
  return `${name(first)} ${iGoFirst ? "set" : "sets"} off first and ${iGoFirst ? "meet" : "meets"} ${joins.join(", then ")}.`;
}
