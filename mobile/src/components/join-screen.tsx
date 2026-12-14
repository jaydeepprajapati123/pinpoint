import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { friendlyError } from "@/lib/errors";
import { formatRoomCode } from "@/lib/room-code";
import { createRoom, fetchMyRooms, fetchRoom, joinRoom, type MyRoom } from "@/lib/rooms";
import { displayNameSchema, firstError, roomCodeSchema } from "@/lib/schemas";
import { getSupabaseBrowserClient } from "../lib/supabase";
import { Button, Card, ErrorText, Field } from "./ui";

export type OpenRoom = { id: string; code: string; name: string };

const JOIN_MESSAGES = {
  not_found: "No active room uses that code.",
  rate_limited: "Too many wrong codes. Wait about 10 minutes, then try again.",
  locked: "This room is locked. Ask the owner to unlock it.",
} as const;

export function JoinScreen({ userId, onOpen }: { userId: string | null; onOpen: (room: OpenRoom) => void }) {
  return (
    <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerClassName="gap-4 p-4" keyboardShouldPersistTaps="handled">
        <View className="pt-4">
          <Text className="text-3xl font-bold text-foreground">Pinpoint</Text>
          <Text className="text-base text-muted-foreground">Phase 0 test build</Text>
        </View>
        <ProfileGate userId={userId} onOpen={onOpen} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/** Asks for a name first: the database needs a profile before anyone can create or join a room. */
function ProfileGate({ userId, onOpen }: { userId: string | null; onOpen: (room: OpenRoom) => void }) {
  const [profileFor, setProfileFor] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    getSupabaseBrowserClient()
      .from("profiles")
      .select("id")
      .eq("id", userId)
      .maybeSingle()
      .then(({ data }) => {
        if (!cancelled && data) setProfileFor(data.id);
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  if (userId && profileFor === userId) return <Rooms userId={userId} onOpen={onOpen} />;

  const save = async () => {
    const parsed = displayNameSchema.safeParse(name);
    if (!parsed.success) return setError(firstError(parsed));
    setPending(true);
    setError(null);
    try {
      const supabase = getSupabaseBrowserClient();
      const { data } = await supabase.auth.getSession();
      if (!data.session) {
        const { error: signInError } = await supabase.auth.signInAnonymously();
        if (signInError) throw signInError;
      }
      const { data: profile, error: profileError } = await supabase.rpc("set_profile", {
        p_display_name: parsed.data,
      });
      if (profileError) throw profileError;
      setProfileFor(profile.id);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setPending(false);
    }
  };

  return (
    <Card title="What should we call you?">
      <Field label="Your name" value={name} onChangeText={setName} autoComplete="name" maxLength={40} onSubmitEditing={save} />
      <ErrorText>{error}</ErrorText>
      <Button onPress={save} pending={pending}>
        Continue as guest
      </Button>
    </Card>
  );
}

function Rooms({ userId, onOpen }: { userId: string; onOpen: (room: OpenRoom) => void }) {
  const [rooms, setRooms] = useState<MyRoom[]>([]);
  const [code, setCode] = useState("");
  const [pending, setPending] = useState<"join" | "create" | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchMyRooms(userId)
      .then((rows) => !cancelled && setRooms(rows))
      .catch((err) => !cancelled && setError(friendlyError(err)));
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const run = async (kind: "join" | "create", action: () => Promise<OpenRoom>) => {
    setPending(kind);
    setError(null);
    try {
      onOpen(await action());
    } catch (err) {
      setError(friendlyError(err));
      setPending(null);
    }
  };

  const join = () => {
    const parsed = roomCodeSchema.safeParse(code);
    if (!parsed.success) return setError(firstError(parsed));
    void run("join", async () => {
      const result = await joinRoom(parsed.data);
      if (result.status !== "ok") throw new Error(JOIN_MESSAGES[result.status]);
      const room = await fetchRoom(result.room_id);
      if (!room) throw new Error("This room isn't available.");
      return room;
    });
  };

  return (
    <>
      <Card title="Join a room">
        <Field
          label="Room code"
          value={code}
          onChangeText={setCode}
          autoCapitalize="characters"
          autoCorrect={false}
          placeholder="ABCD-2345"
          onSubmitEditing={join}
        />
        <ErrorText>{error}</ErrorText>
        <Button onPress={join} pending={pending === "join"} disabled={pending !== null}>
          Join
        </Button>
        <Button
          variant="secondary"
          onPress={() => void run("create", () => createRoom("Phase 0 test"))}
          pending={pending === "create"}
          disabled={pending !== null}
        >
          Create a test room
        </Button>
      </Card>
      {rooms.length > 0 && (
        <Card title="Your rooms">
          {rooms.map(({ room }) => (
            <Pressable
              key={room.id}
              accessibilityRole="button"
              onPress={() => onOpen(room)}
              className="min-h-12 flex-row items-center justify-between gap-3 active:opacity-70"
            >
              <Text className="flex-1 text-base text-foreground" numberOfLines={1}>
                {room.name}
              </Text>
              <Text className="text-sm text-muted-foreground">{formatRoomCode(room.code)}</Text>
            </Pressable>
          ))}
        </Card>
      )}
    </>
  );
}
