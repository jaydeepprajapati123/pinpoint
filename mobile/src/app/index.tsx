import { useAuth } from "@pinpoint/core/auth";
import { friendlyError } from "@pinpoint/core/errors";
import { formatAgo } from "@pinpoint/core/geo/freshness";
import { formatRoomCode, roomPath } from "@pinpoint/core/room-code";
import { createRoom, fetchMyRooms, type MyRoom } from "@pinpoint/core/rooms";
import { firstError, roomNameSchema } from "@pinpoint/core/schemas";
import { toDeviceTime } from "@pinpoint/core/server-clock";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { JoinForm } from "@/components/join-form";
import { LoginPanel } from "@/components/login-panel";
import { NameForm } from "@/components/name-form";
import { Button, Card, ErrorText, Field, Hint, Loading, Page, TextButton } from "@/components/ui";

export default function HomeScreen() {
  const auth = useAuth();
  const router = useRouter();
  const [renaming, setRenaming] = useState(false);

  if (auth.status === "unconfigured") {
    return (
      <Page>
        <Hint>Supabase isn&apos;t configured. Copy .env.example to .env.local, fill it in and restart Expo.</Hint>
      </Page>
    );
  }
  if (auth.status === "loading") return <Loading />;

  const { userId, profile, account } = auth;

  if (!userId) {
    return (
      <Page>
        <View className="gap-2 pt-4">
          <Text className="text-base font-bold text-primary">Pinpoint</Text>
          <Text accessibilityRole="header" className="text-3xl font-bold text-foreground">
            See where your group is, and meet up without the back-and-forth.
          </Text>
        </View>
        <Card title="Get started">
          <LoginPanel />
        </Card>
        <Card title="Have a room code?">
          <JoinForm />
        </Card>
      </Page>
    );
  }

  if (!profile || renaming) {
    return (
      <Page>
        <Card title={profile ? "Change your name" : "What should we call you?"}>
          <NameForm
            initialName={profile?.display_name ?? account?.suggestedName ?? ""}
            submitLabel={profile ? "Save" : "Continue"}
            onSaved={() => setRenaming(false)}
          />
          {profile ? (
            <TextButton onPress={() => setRenaming(false)}>Cancel</TextButton>
          ) : (
            <TextButton onPress={() => router.push("/account")}>Not you? Open your account</TextButton>
          )}
        </Card>
      </Page>
    );
  }

  return (
    <Page>
      <View className="pt-4">
        <Text accessibilityRole="header" className="text-3xl font-bold text-foreground">
          Hi, {profile.display_name}
        </Text>
        <View className="flex-row flex-wrap gap-x-5">
          <TextButton onPress={() => setRenaming(true)}>Change name</TextButton>
          <TextButton onPress={() => router.push("/account")}>
            {account?.isGuest ? "Guest: save your account" : "Your account"}
          </TextButton>
        </View>
      </View>
      <MyRooms userId={userId} />
      <Card title="Start a room">
        <CreateRoom />
      </Card>
      <Card title="Join a room">
        <JoinForm />
      </Card>
    </Page>
  );
}

function MyRooms({ userId }: { userId: string }) {
  const router = useRouter();
  const [loaded, setLoaded] = useState<{ rooms: MyRoom[]; at: number }>({ rooms: [], at: 0 });
  const [error, setError] = useState<string | null>(null);

  // On every visit: rooms change while this screen sits underneath another one.
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      fetchMyRooms(userId)
        .then((rooms) => {
          if (cancelled) return;
          setLoaded({ rooms, at: Date.now() });
          setError(null);
        })
        .catch((err) => !cancelled && setError(friendlyError(err)));
      return () => {
        cancelled = true;
      };
    }, [userId]),
  );

  if (loaded.rooms.length === 0 && !error) return null;
  return (
    <Card title="Your rooms">
      <ErrorText>{error}</ErrorText>
      {loaded.rooms.map(({ room, role }) => (
        <Pressable
          key={room.id}
          accessibilityRole="button"
          onPress={() => router.push(roomPath(room.code) as `/r/${string}`)}
          className="min-h-12 justify-center rounded-2xl bg-muted px-4 py-2 active:opacity-70"
        >
          <Text className="text-base font-semibold text-foreground" numberOfLines={1}>
            {room.name}
          </Text>
          <Hint>
            {formatRoomCode(room.code)}
            {role === "owner" && " · yours"}
            {room.last_active_at && ` · active ${formatAgo(toDeviceTime(Date.parse(room.last_active_at)), loaded.at)}`}
          </Hint>
        </Pressable>
      ))}
    </Card>
  );
}

function CreateRoom() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const submit = async () => {
    const parsed = roomNameSchema.safeParse(name);
    if (!parsed.success) return setError(firstError(parsed));
    setPending(true);
    setError(null);
    try {
      const room = await createRoom(parsed.data);
      setName("");
      router.push(roomPath(room.code) as `/r/${string}`);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setPending(false);
    }
  };

  return (
    <>
      <Field
        label="Room name"
        value={name}
        onChangeText={setName}
        placeholder="Goa road trip"
        maxLength={60}
        onSubmitEditing={submit}
      />
      <ErrorText>{error}</ErrorText>
      <Button onPress={submit} pending={pending}>
        Create room
      </Button>
    </>
  );
}
