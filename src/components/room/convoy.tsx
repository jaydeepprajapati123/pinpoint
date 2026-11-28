"use client";

import { Car, Flag, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** In the directions panel: offer to lead the room to this pin as a convoy. */
export function ConvoyLeadToggle({
  available,
  reason,
  leading,
  onToggle,
}: {
  /** Only for shared pins while you share your exact location. */
  available: boolean;
  /** Why it isn't available. */
  reason: string | null;
  leading: boolean;
  onToggle: (on: boolean) => void;
}) {
  return (
    <section
      className={cn("flex items-start gap-3 rounded-2xl border p-3", leading && "border-primary bg-primary/5")}
      aria-label="Convoy"
    >
      <Flag className={cn("mt-0.5 size-5 shrink-0", leading ? "text-primary" : "text-muted-foreground")} aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{leading ? "You're leading a convoy" : "Lead a convoy"}</p>
        <p className="text-xs text-muted-foreground">
          {available
            ? leading
              ? "Once you start, the room can join and follow you here. You'll hear if someone falls 5+ min behind."
              : "Invite the room to follow you here, and get told if anyone falls behind."
            : reason}
        </p>
      </div>
      <Button
        size="sm"
        variant={leading ? "outline" : "secondary"}
        className="shrink-0 rounded-full"
        disabled={!available}
        onClick={() => onToggle(!leading)}
      >
        {leading ? "Stop" : "Lead"}
      </Button>
    </section>
  );
}

export type ConvoyInvite = { userId: string; leaderName: string; pinTitle: string };

/** Banners inviting you to join someone's convoy. */
export function ConvoyInvites({
  invites,
  onJoin,
  onDismiss,
}: {
  invites: ConvoyInvite[];
  onJoin: (userId: string) => void;
  onDismiss: (userId: string) => void;
}) {
  if (invites.length === 0) return null;
  return (
    <>
      {invites.map((inv) => (
        <div
          key={inv.userId}
          className="map-glass pointer-events-auto flex max-w-md items-center gap-2 rounded-2xl py-1.5 pr-1.5 pl-3.5 text-sm animate-in fade-in slide-in-from-top-2"
          role="status"
        >
          <Car className="size-4 shrink-0 text-primary" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="font-semibold">{inv.leaderName}</span> is leading a convoy to{" "}
            <span className="font-semibold">{inv.pinTitle}</span>
          </span>
          <Button size="sm" className="shrink-0 rounded-full" onClick={() => onJoin(inv.userId)}>
            Join
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            className="shrink-0 rounded-full"
            onClick={() => onDismiss(inv.userId)}
            aria-label="Dismiss"
          >
            <X />
          </Button>
        </div>
      ))}
    </>
  );
}
