"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { useAuth } from "@/components/auth/auth-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { friendlyError } from "@pinpoint/core/errors";
import { roomPath } from "@pinpoint/core/room-code";
import { createRoom } from "@pinpoint/core/rooms";
import { firstError, roomNameSchema } from "@pinpoint/core/schemas";

export function CreateRoomForm() {
  const router = useRouter();
  const auth = useAuth();
  const isGuest = auth.status === "ready" && auth.account?.isGuest === true;
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  // With Cache Components, Next keeps this page's state while you're in the room (React <Activity>),
  // so coming back would show the old name and a stuck "Creating…". Effects are cleaned up when the
  // page is hidden, which is the moment to reset.
  useEffect(
    () => () => {
      setPending(false);
      setName("");
      setError(null);
    },
    [],
  );

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const parsed = roomNameSchema.safeParse(name);
    if (!parsed.success) return setError(firstError(parsed));

    setPending(true);
    setError(null);
    try {
      const room = await createRoom(parsed.data);
      router.push(roomPath(room.code));
      if (isGuest) {
        toast("Room created", {
          description: "You own it as a guest. Save your account so you don't lose it.",
          action: { label: "Save account", onClick: () => router.push(`/account?next=${roomPath(room.code)}`) },
          duration: 10000,
        });
      }
    } catch (err) {
      setError(friendlyError(err));
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-2" noValidate>
      <Label htmlFor="room-name">Room name</Label>
      <Input
        id="room-name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Goa road trip"
        maxLength={60}
        className="h-12 rounded-2xl px-4 text-base"
        aria-invalid={Boolean(error)}
        aria-describedby={error ? "room-name-error" : undefined}
      />
      {error && (
        <p id="room-name-error" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" disabled={pending} className="mt-1 h-12 rounded-full text-base font-semibold">
        {pending ? "Creating…" : "Create room"}
      </Button>
    </form>
  );
}
