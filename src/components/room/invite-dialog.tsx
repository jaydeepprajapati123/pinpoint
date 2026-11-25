"use client";

import { Copy, Link2, Share2 } from "lucide-react";
import { useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { copyToClipboard } from "@/lib/clipboard";
import { formatRoomCode, roomPath } from "@/lib/room-code";

const noop = () => () => {};

export function InviteDialog({
  open,
  onOpenChange,
  roomName,
  code,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  roomName: string;
  code: string;
}) {
  const canShare = useSyncExternalStore(
    noop,
    () => typeof navigator.share === "function",
    () => false,
  );
  const link = typeof window === "undefined" ? roomPath(code) : `${window.location.origin}${roomPath(code)}`;

  async function share() {
    try {
      await navigator.share({
        title: roomName,
        text: `Join "${roomName}" on Pinpoint with code ${formatRoomCode(code)}`,
        url: link,
      });
    } catch {
      // Dismissed by the user.
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Invite people</DialogTitle>
          <DialogDescription>Anyone with this code or link can join {roomName}.</DialogDescription>
        </DialogHeader>
        <p
          className="rounded-lg bg-muted py-4 text-center font-mono text-3xl font-semibold tracking-[0.2em] select-all"
          aria-label={`Room code ${code.split("").join(" ")}`}
        >
          {formatRoomCode(code)}
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          <Button variant="outline" onClick={() => copyToClipboard(code, "Code copied")}>
            <Copy aria-hidden /> Copy code
          </Button>
          <Button variant="outline" onClick={() => copyToClipboard(link, "Link copied")}>
            <Link2 aria-hidden /> Copy link
          </Button>
          {canShare && (
            <Button className="sm:col-span-2" onClick={share}>
              <Share2 aria-hidden /> Share…
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
