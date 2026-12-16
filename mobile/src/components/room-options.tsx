import { useAuth } from "@pinpoint/core/auth";
import type { Room } from "@pinpoint/core/database.types";
import { friendlyError } from "@pinpoint/core/errors";
import { formatRoomCode } from "@pinpoint/core/room-code";
import { closeRoom, leaveRoom, regenerateRoomCode, setRoomLocked } from "@pinpoint/core/rooms";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Switch, Text, View } from "react-native";
import { stopSharing } from "@/lib/background-sharing";
import { confirm } from "@/lib/confirm";
import { Panel } from "./panel";
import { PushSettings } from "./push-settings";
import { Button, Card, ErrorText, Hint, Notice } from "./ui";

/** Owner controls, your account, and leaving. */
export function RoomOptions({
  room,
  memberCount,
  userId,
  isOwner,
  sharing,
  refresh,
  onClose,
}: {
  room: Room;
  memberCount: number;
  userId: string;
  isOwner: boolean;
  /** Sharing into this room from this phone. */
  sharing: boolean;
  refresh: () => Promise<void>;
  onClose: () => void;
}) {
  const router = useRouter();
  const auth = useAuth();
  const isGuest = auth.status === "ready" && auth.account?.isGuest === true;
  const locked = room.is_locked === true;
  const [busy, setBusy] = useState<"lock" | "code" | "close" | "leave" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const run = async (what: NonNullable<typeof busy>, action: () => Promise<string | void>) => {
    setBusy(what);
    setError(null);
    setDone(null);
    try {
      setDone((await action()) ?? null);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(null);
    }
  };

  const setLocked = (on: boolean) =>
    run("lock", async () => {
      await setRoomLocked(room.id, on);
      await refresh();
    });

  const newCode = () =>
    run("code", async () => {
      const code = await regenerateRoomCode(room.id);
      await refresh();
      return `New code: ${formatRoomCode(code)}`;
    });

  const exit = (what: "close" | "leave", action: (roomId: string) => Promise<void>) =>
    run(what, async () => {
      // Off the phone first, so nothing is sent to a room this person isn't in.
      if (sharing) await stopSharing(room.id, userId);
      await action(room.id);
      router.dismissTo("/");
    });

  const leaveWarning = !isOwner
    ? "You'll stop seeing this room. You can rejoin with the code."
    : memberCount > 1
      ? "Ownership passes to the member who joined earliest."
      : "You're the only member, so the room will be deleted.";

  return (
    <Panel title="Room options" onClose={onClose}>
      <ErrorText>{error}</ErrorText>
      {done && <Notice>{done}</Notice>}

      {isOwner && (
        <Card title="Owner controls">
          <View className="min-h-12 flex-row items-center gap-3">
            <View className="flex-1">
              <Text className="text-base font-medium text-card-foreground">Lock room</Text>
              <Hint>No one new can join while it&apos;s locked.</Hint>
            </View>
            <Switch
              accessibilityLabel="Lock room"
              value={busy === "lock" ? !locked : locked}
              disabled={busy !== null}
              onValueChange={(on) => void setLocked(on)}
            />
          </View>
          <Button
            variant="secondary"
            pending={busy === "code"}
            disabled={busy !== null}
            onPress={() =>
              confirm(
                "Make a new room code?",
                "The current code and invite links stop working. People already in the room stay in.",
                "New code",
                () => void newCode(),
              )
            }
          >
            New room code
          </Button>
          <Button
            variant="danger"
            pending={busy === "close"}
            disabled={busy !== null}
            onPress={() =>
              confirm(
                "Close this room for everyone?",
                "The room, its members and everything shared in it are deleted. This can't be undone.",
                "Close room",
                () => void exit("close", closeRoom),
              )
            }
          >
            Close room for everyone
          </Button>
        </Card>
      )}

      <PushSettings />

      <Card title="You">
        {isGuest && isOwner && (
          <Hint>You own this room as a guest. If this app loses its data, you lose the room.</Hint>
        )}
        <Button
          variant="secondary"
          disabled={busy !== null}
          onPress={() => {
            onClose();
            router.push("/account");
          }}
        >
          {isGuest ? "Save your account" : "Your account"}
        </Button>
        <Button
          variant="danger"
          pending={busy === "leave"}
          disabled={busy !== null}
          onPress={() => confirm("Leave this room?", leaveWarning, "Leave", () => void exit("leave", leaveRoom))}
        >
          Leave room
        </Button>
      </Card>
      <Hint>Rooms close after 7 days with no activity.</Hint>
    </Panel>
  );
}
