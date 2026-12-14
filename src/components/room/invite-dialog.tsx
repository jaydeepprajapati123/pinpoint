"use client";

import { Copy, Link2, Share2 } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { copyToClipboard } from "@/lib/clipboard";
import { formatRoomCode, roomPath } from "@pinpoint/core/room-code";

const noop = () => () => {};

export function InviteDialog({
  open,
  onOpenChange,
  roomName,
  code,
  locked = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  roomName: string;
  code: string;
  /** New people can't join while the room is locked. */
  locked?: boolean;
}) {
  const canShare = useSyncExternalStore(
    noop,
    () => typeof navigator.share === "function",
    () => false,
  );
  const link = typeof window === "undefined" ? roomPath(code) : `${window.location.origin}${roomPath(code)}`;
  const [qr, setQr] = useState<{ link: string; svg: string } | null>(null);

  useEffect(() => {
    if (!open || !link.startsWith("http")) return;
    let cancelled = false;
    QRCode.toString(link, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#0a0a0a", light: "#ffffff" } })
      .then((svg) => {
        if (!cancelled) setQr({ link, svg });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open, link]);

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
        {locked && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
            This room is locked, so no one new can join until the owner unlocks it.
          </p>
        )}
        <p
          className="rounded-lg bg-muted py-4 text-center font-mono text-3xl font-semibold tracking-[0.2em] select-all"
          aria-label={`Room code ${code.split("").join(" ")}`}
        >
          {formatRoomCode(code)}
        </p>
        {qr?.link === link && (
          <figure className="flex flex-col items-center gap-1.5">
            <div
              className="size-44 overflow-hidden rounded-xl border bg-white p-1.5 [&>svg]:size-full"
              role="img"
              aria-label="QR code for the room link"
              // Generated locally from the room link by the qrcode library.
              dangerouslySetInnerHTML={{ __html: qr.svg }}
            />
            <figcaption className="text-xs text-muted-foreground">Scan with a phone camera to join</figcaption>
          </figure>
        )}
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
