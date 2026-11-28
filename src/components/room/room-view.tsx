"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { NameForm } from "@/components/auth/name-form";
import { JoinRoomForm } from "@/components/home/join-room-form";
import { SetupNotice } from "@/components/setup-notice";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useRoom } from "@/hooks/use-room";
import { friendlyError } from "@/lib/errors";
import { formatRoomCode, isValidRoomCode, normalizeRoomCode, roomPath } from "@/lib/room-code";
import { joinRoom } from "@/lib/rooms";
import { LiveRoom } from "./live-room";
import { RoomSkeleton } from "./room-skeleton";

type JoinState =
  | { status: "pending" }
  | { status: "ok"; roomId: string }
  | { status: "not_found" }
  | { status: "rate_limited" }
  | { status: "locked" }
  | { status: "error"; message: string };

export function RoomView({ code: rawCode }: { code: string }) {
  const auth = useAuth();
  const code = normalizeRoomCode(decodeURIComponent(rawCode));
  const [join, setJoin] = useState<JoinState>({ status: "pending" });
  const attemptedFor = useRef<string | null>(null);

  const hasProfile = auth.status === "ready" && auth.profile !== null;
  const validCode = isValidRoomCode(code);

  // Opening /r/CODE is how you join: join_room is idempotent for existing members.
  useEffect(() => {
    if (!hasProfile || !validCode || attemptedFor.current === code) return;
    attemptedFor.current = code;
    joinRoom(code)
      .then((result) => setJoin(result.status === "ok" ? { status: "ok", roomId: result.room_id } : result))
      .catch((err) => setJoin({ status: "error", message: friendlyError(err) }));
  }, [hasProfile, validCode, code]);

  if (auth.status === "unconfigured") {
    return (
      <Centered>
        <SetupNotice />
      </Centered>
    );
  }
  if (auth.status === "loading") return <RoomSkeleton />;

  if (!validCode) return <NotFound code={code} />;

  if (!auth.profile) {
    return (
      <Centered>
        <Card>
          <CardHeader>
            <CardTitle>You&apos;re invited to a room</CardTitle>
            <CardDescription>
              Room code <span className="font-mono">{formatRoomCode(code)}</span>. Enter your name to join.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            <NameForm submitLabel="Join" />
            <p className="text-sm text-muted-foreground">
              Have a saved account?{" "}
              <Link
                href={`/sign-in?next=${encodeURIComponent(roomPath(code))}`}
                className="font-medium text-foreground underline underline-offset-4"
              >
                Sign in to join
              </Link>
            </p>
          </CardContent>
        </Card>
      </Centered>
    );
  }

  switch (join.status) {
    case "pending":
      return <RoomSkeleton />;
    case "not_found":
      return <NotFound code={code} />;
    case "rate_limited":
      return (
        <Message title="Too many tries">
          You&apos;ve entered several wrong codes. Wait about 10 minutes, then try again.
        </Message>
      );
    case "locked":
      return (
        <Message title="This room is locked">
          The owner isn&apos;t letting new people join right now. Ask them to unlock it, then open the link again.
        </Message>
      );
    case "error":
      return <Message title="Couldn't open this room">{join.message}</Message>;
    case "ok":
      return <JoinedRoom roomId={join.roomId} urlCode={code} currentUserId={auth.userId!} />;
  }
}

function JoinedRoom({
  roomId,
  urlCode,
  currentUserId,
}: {
  roomId: string;
  urlCode: string;
  currentUserId: string;
}) {
  const { state, refresh } = useRoom(roomId);
  const liveCode = state.status === "ready" ? state.room.code : null;

  // The owner can regenerate the code; keep the address bar shareable without re-running the join.
  useEffect(() => {
    if (liveCode && liveCode !== urlCode) {
      window.history.replaceState(null, "", roomPath(liveCode));
    }
  }, [liveCode, urlCode]);

  if (state.status === "loading") return <RoomSkeleton />;
  if (state.status === "gone") {
    return (
      <Message title="This room isn't available">
        It was closed, or you&apos;re no longer a member.
      </Message>
    );
  }
  if (state.status === "error") return <Message title="Couldn't load this room">{state.message}</Message>;

  return (
    <LiveRoom room={state.room} members={state.members} currentUserId={currentUserId} refresh={refresh} />
  );
}

function Centered({ children }: { children: ReactNode }) {
  return <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-4 px-4 py-10">{children}</main>;
}

function Message({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Centered>
      <Card>
        <CardHeader>
          <CardTitle>{title}</CardTitle>
          <CardDescription>{children}</CardDescription>
        </CardHeader>
        <CardContent>
          <Button nativeButton={false} render={<Link href="/" />}>
            Go home
          </Button>
        </CardContent>
      </Card>
    </Centered>
  );
}

function NotFound({ code }: { code: string }) {
  return (
    <Centered>
      <Card>
        <CardHeader>
          <CardTitle>Room not found</CardTitle>
          <CardDescription>
            No active room uses <span className="font-mono">{formatRoomCode(code) || "that code"}</span>. Check
            the code, or ask for a new one: owners can change it, and rooms close after 7 days without
            activity.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <JoinRoomForm />
        </CardContent>
      </Card>
    </Centered>
  );
}
