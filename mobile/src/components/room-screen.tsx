import type { Room } from "@pinpoint/core/database.types";
import { friendlyError } from "@pinpoint/core/errors";
import { formatAgo } from "@pinpoint/core/geo/freshness";
import { formatRoomCode, roomPath } from "@pinpoint/core/room-code";
import { leaveRoom, type MemberWithProfile } from "@pinpoint/core/rooms";
import { formatTimeLeft } from "@pinpoint/core/share-timer";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Alert, Linking, Pressable, ScrollView, Share, Switch, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  getShares,
  getShareStats,
  LocationBlockedError,
  startSharing,
  stopSharing,
  subscribeSharing,
} from "../lib/background-sharing";
import type { ShareStats } from "../lib/share-stats";
import { getSiteUrl } from "../lib/site";
import { useFakeCrowd } from "../lib/use-fake-crowd";
import { useRoomLive } from "../lib/use-room-live";
import { RoomMap, type MapPerson } from "./room-map";
import { BackButton, Button, ErrorText, TextButton } from "./ui";

const FALLBACK_COLOR = "#64748b";
const CROWD_SIZE = 20;
const DURATIONS = [
  { label: "Until I stop", ms: null },
  { label: "2 min", ms: 2 * 60_000 },
  { label: "1 h", ms: 60 * 60_000 },
] as const;

export function RoomScreen({
  room,
  members,
  userId,
}: {
  room: Room;
  members: MemberWithProfile[];
  userId: string;
}) {
  const router = useRouter();
  const { locations, status, error: loadError } = useRoomLive(room.id);
  const shares = useSyncExternalStore(subscribeSharing, getShares);
  const stats = useSyncExternalStore(subscribeSharing, getShareStats);
  const share = shares.find((s) => s.roomId === room.id) ?? null;

  const [now, setNow] = useState(Date.now);
  const [approximate, setApproximate] = useState(share?.approximate ?? false);
  const [durationMs, setDurationMs] = useState<number | null>(null);
  const [crowd, setCrowd] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<{ message: string; blocked: boolean } | null>(null);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(id);
  }, []);

  const people = useMemo<MapPerson[]>(() => {
    const byId = new Map(members.map((m) => [m.user_id, m.profile]));
    return Object.values(locations)
      .map((l) => ({
        id: l.userId,
        name: byId.get(l.userId)?.display_name ?? "?",
        color: byId.get(l.userId)?.avatar_color ?? FALLBACK_COLOR,
        lat: l.lat,
        lng: l.lng,
        accuracy: l.accuracy,
        updatedAt: l.updatedAt,
      }))
      .sort((a, b) => Number(b.id === userId) - Number(a.id === userId));
  }, [members, locations, userId]);
  const fakes = useFakeCrowd(crowd ? CROWD_SIZE : 0, people[0] ?? null);

  const toggle = async () => {
    setPending(true);
    setError(null);
    try {
      if (share) await stopSharing(room.id, userId);
      else {
        const until = durationMs === null ? null : Date.now() + durationMs;
        await startSharing({ roomId: room.id, approximate, until }, userId);
      }
    } catch (err) {
      setError({ message: friendlyError(err), blocked: err instanceof LocationBlockedError });
    } finally {
      setPending(false);
    }
  };

  const invite = () => {
    const link = new URL(roomPath(room.code), getSiteUrl()).toString();
    // Rejects only when the phone can't open its share sheet; the code is on screen either way.
    Share.share({ message: `Join "${room.name}" on Pinpoint with code ${formatRoomCode(room.code)}: ${link}` }).catch(
      () => {},
    );
  };

  const leave = async () => {
    setError(null);
    try {
      // Off the phone first, so nothing is sent to a room this person has left.
      if (share) await stopSharing(room.id, userId);
      await leaveRoom(room.id);
      router.dismissTo("/");
    } catch (err) {
      setError({ message: friendlyError(err), blocked: false });
    }
  };

  const confirmLeave = () => {
    const isOwner = room.owner_id === userId;
    const consequence = !isOwner
      ? "You'll stop seeing this room. You can rejoin with the code."
      : members.length > 1
        ? "Ownership passes to the member who joined earliest."
        : "You're the only member, so the room will be deleted.";
    Alert.alert("Leave this room?", consequence, [
      { text: "Cancel", style: "cancel" },
      { text: "Leave", style: "destructive", onPress: () => void leave() },
    ]);
  };

  return (
    <SafeAreaView className="flex-1 bg-background">
      <View className="flex-row items-center gap-3 px-4 py-2">
        <BackButton />
        <View className="flex-1">
          <Text className="text-base font-bold text-foreground" numberOfLines={1}>
            {room.name}
          </Text>
          <Text selectable className="text-sm text-muted-foreground">
            {formatRoomCode(room.code)} · {status}
          </Text>
        </View>
        <TextButton onPress={invite}>Invite</TextButton>
      </View>

      <RoomMap people={[...people, ...fakes]} now={now} />

      <ScrollView className="max-h-[45%] bg-card" contentContainerClassName="gap-3 p-4">
        {!share && (
          <>
            <View className="flex-row gap-2">
              {DURATIONS.map((d) => (
                <Pressable
                  key={d.label}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: durationMs === d.ms }}
                  onPress={() => setDurationMs(d.ms)}
                  className={`min-h-11 flex-1 items-center justify-center rounded-full px-2 ${durationMs === d.ms ? "bg-primary" : "bg-secondary"}`}
                >
                  <Text
                    className={`text-sm font-semibold ${durationMs === d.ms ? "text-primary-foreground" : "text-secondary-foreground"}`}
                  >
                    {d.label}
                  </Text>
                </Pressable>
              ))}
            </View>
            <ToggleRow label="Approximate (about 500 m)" value={approximate} onChange={setApproximate} />
          </>
        )}
        <ErrorText>{error?.message ?? loadError}</ErrorText>
        {error?.blocked && (
          <Button variant="secondary" onPress={() => void Linking.openSettings()}>
            Open settings
          </Button>
        )}
        <Button variant={share ? "danger" : "primary"} onPress={() => void toggle()} pending={pending}>
          {share ? "Stop sharing" : "Share my location"}
        </Button>
        {share && (
          <Text className="text-sm text-muted-foreground">
            {share.approximate ? "Sharing an approximate position" : "Sharing your exact position"}
            {share.until !== null && ` · stops in ${formatTimeLeft(share.until, now)}`}
          </Text>
        )}

        {members.map((m) => {
          const location = locations[m.user_id];
          return (
            <View key={m.user_id} className="flex-row justify-between gap-3">
              <Text className="flex-1 text-sm text-foreground" numberOfLines={1}>
                {m.profile?.display_name ?? "?"}
                {m.user_id === userId && " (you)"}
              </Text>
              <Text className="text-sm text-muted-foreground">
                {location ? formatAgo(location.updatedAt, now) : m.is_sharing ? "Finding location…" : "Not sharing"}
              </Text>
            </View>
          );
        })}
        <TextButton danger onPress={confirmLeave}>
          Leave room
        </TextButton>

        {stats && <StatsPanel stats={stats} active={shares.length > 0} now={now} />}
        <ToggleRow label={`Map test: ${CROWD_SIZE} moving people`} value={crowd} onChange={setCrowd} />
      </ScrollView>
    </SafeAreaView>
  );
}

function ToggleRow({ label, value, onChange }: { label: string; value: boolean; onChange: (on: boolean) => void }) {
  return (
    <View className="min-h-11 flex-row items-center justify-between gap-3">
      <Text className="flex-1 text-sm text-foreground">{label}</Text>
      <Switch accessibilityLabel={label} value={value} onValueChange={onChange} />
    </View>
  );
}

const percent = (level: number | null) => (level === null ? "?" : `${Math.round(level * 100)}%`);
const seconds = (ms: number) => `${Math.round(ms / 1000)} s`;

/** The numbers to write down after the locked-phone test. */
function StatsPanel({ stats, active, now }: { stats: ShareStats; active: boolean; now: number }) {
  const silentFor = now - (stats.lastSentAt ?? stats.startedAt);
  const rows: [string, string][] = [
    ["Started", formatAgo(stats.startedAt, now)],
    ["Positions from phone", String(stats.fixes)],
    ["Sent", `${stats.sent} (${stats.sentInBackground} in background)`],
    ["Longest silence", seconds(active ? Math.max(stats.longestGapMs, silentFor) : stats.longestGapMs)],
    ["Times not live (over 45 s)", String(stats.gapsOverLive)],
    ["Failed sends", String(stats.failed)],
    ["Battery", `${percent(stats.batteryAtStart)} → ${percent(stats.battery)}`],
  ];
  return (
    <View className="gap-1 rounded-2xl bg-muted p-3">
      <Text className="text-sm font-bold text-foreground">{active ? "Current test" : "Last test"}</Text>
      {rows.map(([label, value]) => (
        <View key={label} className="flex-row justify-between gap-3">
          <Text className="text-sm text-muted-foreground">{label}</Text>
          <Text className="text-sm font-medium text-foreground">{value}</Text>
        </View>
      ))}
      {stats.lastError && <Text className="text-xs text-destructive">Last error: {stats.lastError}</Text>}
    </View>
  );
}
