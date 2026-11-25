"use client";

import Link from "next/link";
import { ShieldAlert, X } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

/** Small "Guest" chip that leads to the account page. */
export function GuestBadge() {
  return (
    <Badge
      variant="outline"
      className="border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 dark:bg-amber-950/30 dark:text-amber-100"
      render={<Link href="/account" title="Guest account: save it so you don't lose your rooms" />}
    >
      Guest · Save account
    </Badge>
  );
}

/** Shown in rooms a guest owns: losing the guest session would orphan the room's ownership. */
export function GuestOwnerBanner({ roomPath }: { roomPath: string }) {
  const [dismissed, setDismissed] = useState(false);
  if (dismissed) return null;

  return (
    <div
      role="status"
      className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-950 dark:bg-amber-950/30 dark:text-amber-100"
    >
      <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      <p className="flex-1">
        You own this room as a guest. If this browser loses its data, you lose the room.{" "}
        <Link href={`/account?next=${encodeURIComponent(roomPath)}`} className="font-medium underline underline-offset-2">
          Save your account
        </Link>
      </p>
      <Button
        variant="ghost"
        size="icon-xs"
        className="-mt-0.5 -mr-0.5"
        onClick={() => setDismissed(true)}
        aria-label="Dismiss"
      >
        <X />
      </Button>
    </div>
  );
}
