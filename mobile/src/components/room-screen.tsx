import BottomSheet, { BottomSheetScrollView } from "@gorhom/bottom-sheet";
import type { Room } from "@pinpoint/core/database.types";
import { deleteMessage, sendMessage } from "@pinpoint/core/chat";
import { friendlyError } from "@pinpoint/core/errors";
import { APPROX_CELL_M } from "@pinpoint/core/geo/approximate";
import type { LatLng } from "@pinpoint/core/geo/distance";
import { freshness } from "@pinpoint/core/geo/freshness";
import type { MemberLocation } from "@pinpoint/core/locations";
import { createPin, deletePin, updatePin, type Pin, type PinFields } from "@pinpoint/core/pins";
import { addReaction, removeReaction, summarizeReactions, type ReactionEmoji } from "@pinpoint/core/reactions";
import { formatRoomCode } from "@pinpoint/core/room-code";
import { removeMember, type MemberWithProfile } from "@pinpoint/core/rooms";
import { useRoomChannel, type ChannelStatus } from "@pinpoint/core/use-room-channel";
import { Stack } from "expo-router";
import EllipsisVertical from "lucide-react-native/icons/ellipsis-vertical";
import Lock from "lucide-react-native/icons/lock";
import MapPinPlus from "lucide-react-native/icons/map-pin-plus";
import MessageCircle from "lucide-react-native/icons/message-circle";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Pressable, Text, useColorScheme, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getLastFix, getShares, subscribeSharing } from "@/lib/background-sharing";
import { FALLBACK_COLOR, THEME } from "@/lib/colors";
import { confirm } from "@/lib/confirm";
import { CROWD_SIZE, useFakeCrowd } from "@/lib/use-fake-crowd";
import { useNotice, type Notice as RoomNotice } from "@/lib/use-notice";
import { useRoomNews } from "@/lib/use-room-news";
import { ChatPanel } from "./chat-panel";
import { Icon, IconButton, MapButton } from "./icon";
import { InvitePanel } from "./invite-panel";
import { MemberList } from "./member-list";
import { PinCard } from "./pin-card";
import { PinForm, type PinTarget } from "./pin-form";
import { PinList } from "./pin-list";
import { PollForm } from "./poll-form";
import { Polls } from "./polls";
import { RoomMap, type MapFocus, type MapPerson } from "./room-map";
import { RoomOptions } from "./room-options";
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

/** The full-screen layer on top of the room; one at a time. */
type OpenPanel = { kind: "chat" | "invite" | "options" | "poll" } | { kind: "pin"; target: PinTarget };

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
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const dark = useColorScheme() === "dark";
  const theme = THEME[dark ? "dark" : "light"];
  const isOwner = room.owner_id === userId;
  const live = useRoomChannel(room.id, userId);
  const { locations: received, pins, presence, online, status, loadError, updatePresence, applyPin, forgetPin } = live;
  const { applyMessage, forgetMessage, applyReaction } = live;
  const shares = useSyncExternalStore(subscribeSharing, getShares);
  const fix = useSyncExternalStore(subscribeSharing, getLastFix);
  const share = shares.find((s) => s.roomId === room.id) ?? null;
  const sharing = share !== null;

  const [now, setNow] = useState(Date.now);
  const [focus, setFocus] = useState<MapFocus>(null);
  const sheet = useRef<BottomSheet>(null);
  const [sheetIndex, setSheetIndex] = useState(1);
  const [crowd, setCrowd] = useState(false);
  const [panel, setPanel] = useState<OpenPanel | null>(null);
  const [placing, setPlacing] = useState(false);
  const { notice, notify, dismiss } = useNotice();
  const closePanel = useCallback(() => setPanel(null), []);
  const openChat = useCallback(() => setPanel({ kind: "chat" }), []);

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

  const showOnMap = (kind: "member" | "pin", id: string) => {
    // A fully open sheet hides the map, and a pin's card needs the space of a half open one.
    const index = Math.min(sheetIndex, kind === "pin" ? 0 : 1);
    if (index !== sheetIndex) {
      sheet.current?.snapToIndex(index);
      // Straight away, so the map flies to the middle of what will be left.
      setSheetIndex(index);
    }
    setPlacing(false);
    setFocus({ kind, id, nonce: Date.now() });
  };

  const authorOf = useCallback(
    (id: string) => {
      const profile = members.find((m) => m.user_id === id)?.profile;
      return { name: profile?.display_name ?? "Unknown", color: profile?.avatar_color ?? FALLBACK_COLOR };
    },
    [members],
  );
  const nameOf = useCallback((id: string) => authorOf(id).name, [authorOf]);

  const others = useMemo(
    () =>
      people
        .filter((p) => !p.isMe && freshness(p.location.updatedAt, Date.now()) !== "stale")
        .map(({ userId, location: { lat, lng, accuracy } }) => ({ userId, lat, lng, accuracy })),
    [people],
  );
  const chatOpen = panel?.kind === "chat";
  const { unread } = useRoomNews({ live, people: others, userId, nameOf, chatOpen, openChat, notify });

  const reactionsByPin = useMemo(
    () => summarizeReactions(live.reactions, userId, nameOf),
    [live.reactions, userId, nameOf],
  );
  const react = (pin: Pin, emoji: ReactionEmoji, on: boolean) => {
    const reaction = { pin_id: pin.id, user_id: userId, emoji };
    applyReaction(reaction, on);
    (on ? addReaction(pin.id, emoji) : removeReaction(pin.id, userId, emoji)).catch((err) => {
      applyReaction(reaction, !on);
      notify(friendlyError(err));
    });
  };

  const pickSpot = useCallback((at: LatLng) => {
    setPlacing(false);
    setPanel({ kind: "pin", target: { at } });
  }, []);

  const savePin = async (target: PinTarget, fields: PinFields) => {
    if ("pin" in target) return applyPin(await updatePin(target.pin.id, fields));
    const pin = await createPin(room.id, target.at, fields);
    applyPin(pin);
    showOnMap("pin", pin.id);
  };

  const askToDelete = (pin: Pin) => {
    const mine = pin.owner_id === userId;
    confirm(
      mine ? "Delete this pin?" : "Remove this pin for everyone?",
      pin.visibility === "room"
        ? `"${pin.title}" disappears for everyone in the room. This can't be undone.`
        : `"${pin.title}" will be deleted. This can't be undone.`,
      mine ? "Delete" : "Remove",
      () =>
        void deletePin(pin.id)
          .then(() => forgetPin(pin.id))
          .catch((err) => notify(friendlyError(err))),
    );
  };

  const askToRemove = (member: MemberWithProfile) =>
    confirm(
      `Remove ${member.profile?.display_name ?? "this person"}?`,
      "They'll lose access right away. They can rejoin if they still have the code, so make a new one if you need to keep them out.",
      "Remove",
      () =>
        void removeMember(room.id, member.user_id)
          .then(refresh)
          .catch((err) => notify(friendlyError(err))),
    );

  const send = useCallback(
    async (body: string) => applyMessage(await sendMessage(room.id, body)),
    [room.id, applyMessage],
  );
  const removeMessage = useCallback(
    async (id: string) => {
      await deleteMessage(id);
      forgetMessage(id);
    },
    [forgetMessage],
  );

  return (
    <View className="flex-1 bg-background">
      {/* With a panel open, swiping back would leave the whole room. */}
      <Stack.Screen options={{ gestureEnabled: panel === null }} />
      <RoomMap
        people={shown}
        pins={pins}
        now={now}
        focus={focus}
        // With the sheet fully open the map is hidden anyway, so frame for the half-open one.
        insets={{ top: insets.top + HEADER_HEIGHT, bottom: snapPoints[Math.min(sheetIndex, 1)] }}
        placing={placing}
        onPick={pickSpot}
        pinCard={(pin, onClose) => (
          <PinCard
            pin={pin}
            authorName={nameOf(pin.owner_id)}
            isMine={pin.owner_id === userId}
            canDelete={pin.owner_id === userId || (isOwner && pin.visibility === "room")}
            reactions={live.reactionsAvailable ? (reactionsByPin.get(pin.id) ?? []) : undefined}
            now={now}
            onReact={(emoji, on) => react(pin, emoji, on)}
            onEdit={() => setPanel({ kind: "pin", target: { pin } })}
            onDelete={() => askToDelete(pin)}
            onClose={onClose}
          />
        )}
        top={
          placing && (
            <View
              accessibilityLiveRegion="polite"
              className="flex-row items-center gap-3 rounded-2xl bg-card px-4 shadow-md"
            >
              <Text className="flex-1 text-base font-semibold text-card-foreground">Tap the map where the pin goes</Text>
              <TextButton onPress={() => setPlacing(false)}>Cancel</TextButton>
            </View>
          )
        }
        actions={
          <>
            <MapButton
              icon={MessageCircle}
              label={unread > 0 ? `Open chat, ${unread} unread` : "Open chat"}
              text="Chat"
              badge={unread}
              onPress={openChat}
            />
            <MapButton
              icon={MapPinPlus}
              label="Add a pin"
              text="Pin"
              onPress={() => {
                setPlacing(true);
                sheet.current?.snapToIndex(0);
              }}
            />
          </>
        }
      />

      <View
        className="absolute inset-x-3 flex-row items-center gap-3 rounded-2xl bg-card pl-4 pr-1 shadow-md"
        style={{ top: insets.top + 4, height: HEADER_HEIGHT - 8 }}
      >
        <BackButton />
        <View className="flex-1">
          <View className="flex-row items-center gap-1">
            {room.is_locked && (
              <View accessible accessibilityLabel="Locked">
                <Icon as={Lock} size={14} color="muted-foreground" />
              </View>
            )}
            <Text className="shrink text-base font-bold text-card-foreground" numberOfLines={1}>
              {room.name}
            </Text>
          </View>
          <Text selectable className="text-sm text-muted-foreground" numberOfLines={1}>
            {formatRoomCode(room.code)} · {STATUS[status]}
          </Text>
        </View>
        <TextButton onPress={() => setPanel({ kind: "invite" })}>Invite</TextButton>
        <IconButton icon={EllipsisVertical} label="Room options" onPress={() => setPanel({ kind: "options" })} />
      </View>

      <BottomSheet
        ref={sheet}
        index={1}
        snapPoints={snapPoints}
        enableDynamicSizing={false}
        onChange={setSheetIndex}
        backgroundStyle={{ backgroundColor: theme.card }}
        handleIndicatorStyle={{ backgroundColor: theme.stale }}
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
            places={pins}
            now={now}
            onFocus={(id) => showOnMap("member", id)}
            onRemove={isOwner ? askToRemove : undefined}
          />
          {live.pollsAvailable && (
            <Polls
              polls={live.polls}
              pins={pins}
              userId={userId}
              isOwner={isOwner}
              nameOf={nameOf}
              onChanged={live.reloadPolls}
              onNew={() => setPanel({ kind: "poll" })}
              onFocusPin={(id) => showOnMap("pin", id)}
            />
          )}
          <PinList pins={pins} userId={userId} nameOf={nameOf} onFocus={(id) => showOnMap("pin", id)} />
          <TestTools share={share} crowd={crowd} onCrowdChange={setCrowd} now={now} />
        </BottomSheetScrollView>
      </BottomSheet>

      {notice && <NoticeBar notice={notice} top={insets.top + HEADER_HEIGHT + 4} onDismiss={dismiss} />}

      {chatOpen && (
        <ChatPanel
          messages={live.messages}
          authorOf={authorOf}
          userId={userId}
          isOwner={isOwner}
          available={live.chatAvailable}
          onSend={send}
          onDelete={removeMessage}
          onClose={closePanel}
        />
      )}
      {panel?.kind === "pin" && (
        <PinForm target={panel.target} onSave={(fields) => savePin(panel.target, fields)} onClose={closePanel} />
      )}
      {panel?.kind === "poll" && (
        <PollForm
          roomId={room.id}
          pins={pins.filter((p) => p.visibility === "room")}
          onCreated={live.reloadPolls}
          onClose={closePanel}
        />
      )}
      {panel?.kind === "invite" && <InvitePanel room={room} onClose={closePanel} />}
      {panel?.kind === "options" && (
        <RoomOptions
          room={room}
          memberCount={members.length}
          userId={userId}
          isOwner={isOwner}
          sharing={sharing}
          refresh={refresh}
          onClose={closePanel}
        />
      )}
    </View>
  );
}

/** A short message over everything but the panels. Tap it to act on it or put it away. */
function NoticeBar({ notice, top, onDismiss }: { notice: RoomNotice; top: number; onDismiss: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLiveRegion="polite"
      accessibilityHint={notice.action ? undefined : "Dismisses this message"}
      onPress={() => {
        onDismiss();
        notice.action?.onPress();
      }}
      className="absolute inset-x-3 min-h-12 flex-row items-center gap-3 rounded-2xl bg-foreground px-4 py-2 active:opacity-80"
      style={{ top, zIndex: 10, elevation: 10 }}
    >
      <Text className="flex-1 text-sm font-medium text-background" numberOfLines={3}>
        {notice.text}
      </Text>
      {notice.action && <Text className="text-sm font-bold text-background underline">{notice.action.label}</Text>}
    </Pressable>
  );
}
