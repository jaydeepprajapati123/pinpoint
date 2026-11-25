"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, CircleUser, DoorOpen, EllipsisVertical, RefreshCw, Trash2, UserPlus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/components/auth/auth-provider";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { copyToClipboard } from "@/lib/clipboard";
import { formatRoomCode, roomPath } from "@/lib/room-code";
import { closeRoom, leaveRoom, regenerateRoomCode } from "@/lib/rooms";
import type { Room } from "@/lib/supabase/database.types";
import { ConfirmDialog } from "./confirm-dialog";
import { InviteDialog } from "./invite-dialog";

type DialogName = "invite" | "leave" | "regenerate" | "close" | null;

export function RoomHeader({
  room,
  isOwner,
  memberCount,
}: {
  room: Room;
  isOwner: boolean;
  memberCount: number;
}) {
  const router = useRouter();
  const auth = useAuth();
  const isGuest = auth.status === "ready" && auth.account?.isGuest === true;
  const [dialog, setDialog] = useState<DialogName>(null);
  const closeDialog = (open: boolean) => !open && setDialog(null);

  const leaveDescription = !isOwner
    ? "You'll stop seeing this room. You can rejoin with the code."
    : memberCount > 1
      ? "Ownership passes to the member who joined earliest."
      : "You're the only member, so the room will be deleted.";

  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b bg-background px-2 sm:px-4">
      <Button
        variant="ghost"
        size="icon"
        nativeButton={false}
        render={<Link href="/" aria-label="Back to home" />}
      >
        <ArrowLeft />
      </Button>

      <div className="min-w-0 flex-1">
        <h1 className="truncate text-base font-semibold">{room.name}</h1>
        <button
          type="button"
          onClick={() => copyToClipboard(room.code, "Code copied")}
          className="font-mono text-xs text-muted-foreground hover:text-foreground"
          title="Copy room code"
        >
          {formatRoomCode(room.code)}
        </button>
      </div>

      <Button variant="outline" size="sm" onClick={() => setDialog("invite")}>
        <UserPlus aria-hidden /> <span className="hidden sm:inline">Invite</span>
        <span className="sr-only sm:hidden">Invite</span>
      </Button>

      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label="Room options" />}>
          <EllipsisVertical />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          {isOwner && (
            <>
              <DropdownMenuItem onClick={() => setDialog("regenerate")}>
                <RefreshCw /> New room code
              </DropdownMenuItem>
              <DropdownMenuItem variant="destructive" onClick={() => setDialog("close")}>
                <Trash2 /> Close room for everyone
              </DropdownMenuItem>
              <DropdownMenuSeparator />
            </>
          )}
          <DropdownMenuItem onClick={() => router.push(`/account?next=${encodeURIComponent(roomPath(room.code))}`)}>
            <CircleUser /> {isGuest ? "Save your account" : "Your account"}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setDialog("leave")}>
            <DoorOpen /> Leave room
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <InviteDialog
        open={dialog === "invite"}
        onOpenChange={closeDialog}
        roomName={room.name}
        code={room.code}
      />

      <ConfirmDialog
        open={dialog === "leave"}
        onOpenChange={closeDialog}
        title="Leave this room?"
        description={leaveDescription}
        confirmLabel="Leave"
        destructive
        onConfirm={async () => {
          await leaveRoom(room.id);
          router.push("/");
        }}
      />

      <ConfirmDialog
        open={dialog === "regenerate"}
        onOpenChange={closeDialog}
        title="Make a new room code?"
        description="The current code and invite links stop working. People already in the room stay in."
        confirmLabel="New code"
        onConfirm={async () => {
          const code = await regenerateRoomCode(room.id);
          toast.success(`New code: ${formatRoomCode(code)}`);
        }}
      />

      <ConfirmDialog
        open={dialog === "close"}
        onOpenChange={closeDialog}
        title="Close this room for everyone?"
        description="The room, its members and everything shared in it are deleted. This can't be undone."
        confirmLabel="Close room"
        destructive
        onConfirm={async () => {
          await closeRoom(room.id);
          router.push("/");
        }}
      />
    </header>
  );
}
