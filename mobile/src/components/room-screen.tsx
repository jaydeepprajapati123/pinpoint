import BottomSheet, { BottomSheetScrollView } from "@gorhom/bottom-sheet";
import type { Room } from "@pinpoint/core/database.types";
import { friendlyError } from "@pinpoint/core/errors";
import { APPROX_CELL_M } from "@pinpoint/core/geo/approximate";
import type { MemberLocation } from "@pinpoint/core/locations";
import { formatRoomCode, roomPath } from "@pinpoint/core/room-code";
import { leaveRoom, type MemberWithProfile } from "@pinpoint/core/rooms";
import { useRoomChannel, type ChannelStatus } from "@pinpoint/core/use-room-channel";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Alert, Share, Text, useColorScheme, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getLastFix, getShares, stopSharing, subscribeSharing } from "@/lib/background-sharing";
import { FALLBACK_COLOR } from "@/lib/colors";
import { getSiteUrl } from "@/lib/site";
import { CROWD_SIZE, useFakeCrowd } from "@/lib/use-fake-crowd";
import { MemberList } from "./member-list";
import { RoomMap, type MapFocus, type MapPerson } from "./room-map";
import { ShareControls } from "./share-controls";
import { TestTools } from "./test-tools";
import { BackButton, ErrorText, TextButton } from "./ui";

const HEADER_HEIGHT = 60;
/** Sheet heights: the sharing switch, half the screen, nearly all of it. */
const PEEK_HEIGHT = 112;
const HALF = 0.45;
const FULL = 0.88;

const STATUS: Record<ChannelStatus, string> = {
  connecting: "connecting…",
  live: "live",
  offline: "reconnecting…",
};

export function RoomScreen({
  room,
  members,
  userId,
  refresh,
}: {
  room: Room;
  members: MemberWithProfile[];
  userId: string;
  refresh: () => Promise<void>;
}) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const dark = useColorScheme() === "dark";
  const { locations: received, presence, online, status, loadError, updatePresence } = useRoomChannel(room.id, userId);
  const shares = useSyncExternalStore(subscribeSharing, getShares);
  const fix = useSyncExternalStore(subscribeSharing, getLastFix);
  const share = shares.find((s) => s.roomId === room.id) ?? null;
  const sharing = share !== null;

  const [now, setNow] = useState(Date.now);
  const [focus, setFocus] = useState<MapFocus>(null);
  const sheet = useRef<BottomSheet>(null);
  const [sheetIndex, setSheetIndex] = useState(1);
  const [crowd, setCrowd] = useState(false);
  const [leaveError, setLeaveError] = useState<string | null>(null);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(id);
  }, []);

  // Tells the others that the ~500 m area is on purpose.
  const sharesArea = share?.approximate ?? false;
  useEffect(() => updatePresence({ approximate: sharesArea || undefined }), [sharesArea, updatePresence]);

  // Your own marker follows the phone directly instead of waiting for the server.
  const locations = useMemo<Record<string, MemberLocation>>(() => {
    if (!sharing || !fix) return received;
    const updatedAt = Math.max(fix.at, received[userId]?.updatedAt ?? 0);
    return { ...received, [userId]: { ...fix, userId, updatedAt } };
  }, [received, sharing, fix, userId]);

  // A position from someone who supposedly isn't sharing means we missed them turning it on.
  const missedChange = members.some((m) => !m.is_sharing && m.user_id !== userId && received[m.user_id]);
  useEffect(() => {
    if (missedChange) void refresh();
  }, [missedChange, refresh]);

  const approximate = useMemo(() => {
    const ids = new Set(Object.keys(presence).filter((id) => presence[id].approximate));
    // A locked phone can't publish that, but its position is still exactly one grid cell wide.
    for (const l of Object.values(received)) if (l.accuracy === APPROX_CELL_M && l.speed === null) ids.add(l.userId);
    if (sharing) {
      if (sharesArea) ids.add(userId);
      else ids.delete(userId);
    }
    return ids;
  }, [presence, received, sharing, sharesArea, userId]);

  const people = useMemo<MapPerson[]>(
    () =>
      members.flatMap((m) => {
        const isMe = m.user_id === userId;
        const location = m.is_sharing || (isMe && sharing) ? locations[m.user_id] : undefined;
        if (!location) return [];
        return [
          {
            userId: m.user_id,
            name: m.profile?.display_name ?? "Unknown",
            color: m.profile?.avatar_color ?? FALLBACK_COLOR,
            isMe,
            approximate: approximate.has(m.user_id),
            location,
          },
        ];
      }),
    [members, locations, approximate, sharing, userId],
  );
  const fakes = useFakeCrowd(crowd ? CROWD_SIZE : 0, people[0]?.location ?? null);
  const shown = useMemo(() => [...people, ...fakes], [people, fakes]);

  const snapPoints = useMemo(
    () => [PEEK_HEIGHT + insets.bottom, Math.round(height * HALF), Math.round(height * FULL)],
    [insets.bottom, height],
  );

  const showOnMap = (id: string) => {
    // A fully open sheet hides the map.
    if (sheetIndex > 1) sheet.current?.snapToIndex(1);
    setFocus({ userId: id, nonce: Date.now() });
  };

  const invite = () => {
    const link = new URL(roomPath(room.code), getSiteUrl()).toString();
    // Rejects only when the phone can't open its share sheet; the code is on screen either way.
    Share.share({ message: `Join "${room.name}" on Pinpoint with code ${formatRoomCode(room.code)}: ${link}` }).catch(
      () => {},
    );
  };

  const leave = async () => {
    setLeaveError(null);
    try {
      // Off the phone first, so nothing is sent to a room this person has left.
      if (share) await stopSharing(room.id, userId);
      await leaveRoom(room.id);
      router.dismissTo("/");
    } catch (err) {
      setLeaveError(friendlyError(err));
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
    <View className="flex-1 bg-background">
      <RoomMap
        people={shown}
        now={now}
        focus={focus}
        // With the sheet fully open the map is hidden anyway, so frame for the half-open one.
        insets={{ top: insets.top + HEADER_HEIGHT, bottom: snapPoints[Math.min(sheetIndex, 1)] }}
      />

      <View
        className="absolute inset-x-3 flex-row items-center gap-3 rounded-2xl bg-card px-4 shadow-md"
        style={{ top: insets.top + 4, height: HEADER_HEIGHT - 8 }}
      >
        <BackButton />
        <View className="flex-1">
          <Text className="text-base font-bold text-card-foreground" numberOfLines={1}>
            {room.name}
          </Text>
          <Text selectable className="text-sm text-muted-foreground" numberOfLines={1}>
            {formatRoomCode(room.code)} · {STATUS[status]}
          </Text>
        </View>
        <TextButton onPress={invite}>Invite</TextButton>
      </View>

      <BottomSheet
        ref={sheet}
        index={1}
        snapPoints={snapPoints}
        enableDynamicSizing={false}
        onChange={setSheetIndex}
        // Colours from global.css: the sheet takes style objects, not class names.
        backgroundStyle={{ backgroundColor: dark ? "rgb(23 27 33)" : "rgb(255 255 255)" }}
        handleIndicatorStyle={{ backgroundColor: dark ? "rgb(109 114 121)" : "rgb(161 165 171)" }}
      >
        <BottomSheetScrollView
          contentContainerStyle={{ gap: 20, paddingHorizontal: 16, paddingBottom: insets.bottom + 24 }}
        >
          <ShareControls
            roomId={room.id}
            userId={userId}
            share={share}
            sharingInRoom={members.some((m) => m.user_id === userId && m.is_sharing)}
            now={now}
            refresh={refresh}
          />
          <ErrorText>{loadError}</ErrorText>
          <MemberList
            members={members}
            userId={userId}
            locations={locations}
            online={online}
            approximate={approximate}
            now={now}
            onFocus={showOnMap}
          />
          <View>
            <ErrorText>{leaveError}</ErrorText>
            <TextButton danger onPress={confirmLeave}>
              Leave room
            </TextButton>
            <TestTools share={share} crowd={crowd} onCrowdChange={setCrowd} now={now} />
          </View>
        </BottomSheetScrollView>
      </BottomSheet>
    </View>
  );
}
