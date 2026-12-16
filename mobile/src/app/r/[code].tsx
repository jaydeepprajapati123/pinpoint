import { useAuth } from "@pinpoint/core/auth";
import { formatRoomCode, isValidRoomCode, normalizeRoomCode } from "@pinpoint/core/room-code";
import { useJoinRoom } from "@pinpoint/core/use-join-room";
import { useRoom } from "@pinpoint/core/use-room";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect } from "react";
import { JoinForm } from "@/components/join-form";
import { LoginPanel } from "@/components/login-panel";
import { NameForm } from "@/components/name-form";
import { RoomScreen } from "@/components/room-screen";
import { Button, Card, Hint, Loading, Page } from "@/components/ui";
import { useAppReturn } from "@/lib/use-app-return";

/** Where invite links land: https://<site>/r/CODE and pinpoint://r/CODE. */
export default function RoomRoute() {
  // ?open=chat comes from a tapped notification.
  const { code, open } = useLocalSearchParams<{ code: string; open?: string }>();
  const normalized = normalizeRoomCode(code);
  // Keyed so that following a different room code starts from a fresh join.
  return <Room key={normalized} code={normalized} openChat={open === "chat"} />;
}

function Room({ code, openChat }: { code: string; openChat: boolean }) {
  const auth = useAuth();
  const validCode = isValidRoomCode(code);
  const join = useJoinRoom(code, validCode && auth.status === "ready" && auth.profile !== null);

  if (auth.status !== "ready") return <Loading />;
  if (!validCode) return <NotFound code={code} />;

  if (!auth.profile) {
    return (
      <Page back>
        <Card title="You're invited to a room">
          <Hint>
            Room code {formatRoomCode(code)}. {auth.userId ? "Tell the group what to call you." : "Sign in or join as a guest."}
          </Hint>
          {auth.userId ? (
            <NameForm submitLabel="Join" initialName={auth.account?.suggestedName ?? ""} />
          ) : (
            <LoginPanel guestLabel="Join as guest" />
          )}
        </Card>
      </Page>
    );
  }

  switch (join.status) {
    case "pending":
      return <Loading />;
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
      return <JoinedRoom roomId={join.roomId} userId={auth.userId!} openChat={openChat} />;
  }
}

function JoinedRoom({ roomId, userId, openChat }: { roomId: string; userId: string; openChat: boolean }) {
  const { state, refresh } = useRoom(roomId);

  // useRoom loads once Realtime connects, which can be slow on a phone. Don't wait for it.
  useEffect(() => void refresh(), [refresh]);
  useAppReturn(() => void refresh());

  switch (state.status) {
    case "loading":
      return <Loading />;
    case "gone":
      return <Message title="This room isn't available">It was closed, or you&apos;re no longer a member.</Message>;
    case "error":
      return <Message title="Couldn't load this room">{state.message}</Message>;
    case "ready":
      return (
        <RoomScreen
          room={state.room}
          members={state.members}
          userId={userId}
          startInChat={openChat}
          refresh={refresh}
        />
      );
  }
}

function Message({ title, children }: { title: string; children: string | string[] }) {
  const router = useRouter();
  return (
    <Page>
      <Card title={title}>
        <Hint>{children}</Hint>
        <Button onPress={() => router.dismissTo("/")}>Go home</Button>
      </Card>
    </Page>
  );
}

function NotFound({ code }: { code: string }) {
  return (
    <Page back>
      <Card title="Room not found">
        <Hint>
          No active room uses {formatRoomCode(code) || "that code"}. Check the code, or ask for a new one: owners can
          change it, and rooms close after 7 days without activity.
        </Hint>
        <JoinForm />
      </Card>
    </Page>
  );
}
