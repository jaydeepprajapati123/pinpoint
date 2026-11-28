"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, CircleUser, DoorOpen, EllipsisVertical, Lock, LockOpen, RefreshCw, Trash2, UserPlus } from "lucide-react";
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
import { friendlyError } from "@/lib/errors";
import { closeRoom, leaveRoom, regenerateRoomCode, setRoomLocked } from "@/lib/rooms";
import type { Room } from "@/lib/supabase/database.types";
import { cn } from "@/lib/utils";
import { ThemePicker } from "@/components/theme-toggle";
import { ConfirmDialog } from "./confirm-dialog";
import { InviteDialog } from "./invite-dialog";

type DialogName = "invite" | "leave" | "regenerate" | "close" | null;

export function RoomHeader({
  room,
  isOwner,
  memberCount,
  avatars,
  hidden = false,
}: {
  room: Room;
  isOwner: boolean;
  memberCount: number;
  /** Small stack of member faces shown in the bar. */
  avatars?: React.ReactNode;
  /** Slides away during turn-by-turn navigation. */
  hidden?: boolean;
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
    <header
      className={cn(
        "pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start gap-2 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] transition-[opacity,translate] duration-300 md:px-4",
        hidden && "pointer-events-none -translate-y-4 opacity-0",
      )}
    >
      <Button
        variant="ghost"
        size="icon"
        className="map-glass pointer-events-auto size-11 shrink-0 rounded-full"
        nativeButton={false}
        render={<Link href="/" aria-label="Back to home" />}
      >
        <ArrowLeft className="size-5" />
      </Button>

      <div className="map-glass pointer-events-auto flex h-11 min-w-0 flex-1 items-center gap-2 rounded-full pr-1.5 pl-4 md:max-w-[22rem] md:flex-none">
        <div className="min-w-0 flex-1 leading-tight">
          <h1 className="flex items-center gap-1 truncate text-[15px] font-semibold tracking-tight">
            {room.is_locked && <Lock className="size-3.5 shrink-0 text-muted-foreground" aria-label="Locked" />}
            <span className="truncate">{room.name}</span>
          </h1>
          <button
            type="button"
            onClick={() => copyToClipboard(room.code, "Code copied")}
            className="block font-mono text-[11px] tracking-wider text-muted-foreground hover:text-foreground"
            title="Copy room code"
          >
            {formatRoomCode(room.code)}
          </button>
        </div>
        {avatars}
        <Button
          size="sm"
          className="h-8 shrink-0 rounded-full px-3"
          onClick={() => setDialog("invite")}
        >
          <UserPlus aria-hidden /> Invite
        </Button>
      </div>

      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon"
              className="map-glass pointer-events-auto size-11 shrink-0 rounded-full"
              aria-label="Room options"
            />
          }
        >
          <EllipsisVertical className="size-5" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          {isOwner && (
            <>
              <DropdownMenuItem
                onClick={() =>
                  setRoomLocked(room.id, !room.is_locked)
                    .then(() =>
                      toast.success(
                        room.is_locked
                          ? "Room unlocked. People with the code can join."
                          : "Room locked. No one new can join until you unlock it.",
                      ),
                    )
                    .catch((err) => toast.error(friendlyError(err)))
                }
              >
                {room.is_locked ? <LockOpen /> : <Lock />} {room.is_locked ? "Unlock room" : "Lock room"}
              </DropdownMenuItem>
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
          <DropdownMenuSeparator />
          <div className="px-1 py-1">
            <ThemePicker />
          </div>
          <p className="px-2 pt-1 pb-1.5 text-[11px] leading-snug text-muted-foreground">
            Rooms close after 7 days with no activity.
          </p>
        </DropdownMenuContent>
      </DropdownMenu>

      <InviteDialog
        open={dialog === "invite"}
        onOpenChange={closeDialog}
        roomName={room.name}
        code={room.code}
        locked={room.is_locked === true}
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
