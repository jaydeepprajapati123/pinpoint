import BottomSheet, { BottomSheetScrollView, type BottomSheetScrollViewMethods } from "@gorhom/bottom-sheet";
import type { Room } from "@pinpoint/core/database.types";
import { deleteMessage, sendMessage } from "@pinpoint/core/chat";
import { friendlyError } from "@pinpoint/core/errors";
import { APPROX_CELL_M } from "@pinpoint/core/geo/approximate";
import type { LatLng } from "@pinpoint/core/geo/distance";
import { freshness } from "@pinpoint/core/geo/freshness";
import type { MemberLocation } from "@pinpoint/core/locations";
import type { MeetCategory, MeetPlace } from "@pinpoint/core/meet/meet";
import { isMeetup, startMeetup } from "@pinpoint/core/meet/meetup";
import { createMeetingPin } from "@pinpoint/core/meet/pin";
import type { Notify } from "@pinpoint/core/notify";
import { createPin, deletePin, updatePin, type Pin, type PinFields } from "@pinpoint/core/pins";
import type { BatteryInfo } from "@pinpoint/core/presence";
import { addReaction, removeReaction, summarizeReactions, type ReactionEmoji } from "@pinpoint/core/reactions";
import { formatRoomCode } from "@pinpoint/core/room-code";
import { removeMember, type MemberWithProfile } from "@pinpoint/core/rooms";
import { locationWithSos } from "@pinpoint/core/sos";
import { pickUpStop } from "@pinpoint/core/use-directions";
import { useRoomChannel, type ChannelStatus } from "@pinpoint/core/use-room-channel";
import { useSos } from "@pinpoint/core/use-sos";
import { useTrip } from "@pinpoint/core/use-trip";
import { Stack } from "expo-router";
import EllipsisVertical from "lucide-react-native/icons/ellipsis-vertical";
import Lock from "lucide-react-native/icons/lock";
import MapPinPlus from "lucide-react-native/icons/map-pin-plus";
import MessageCircle from "lucide-react-native/icons/message-circle";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Alert, Pressable, Text, useColorScheme, useWindowDimensions, Vibration, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { finishSharing, getLastFix, getShares, subscribeSharing } from "@/lib/background-sharing";
import { useBattery } from "@/lib/battery";
import { FALLBACK_COLOR, THEME } from "@/lib/colors";
import { confirm } from "@/lib/confirm";
import { useOpenRoom } from "@/lib/push";
import { locateForSos, phoneDevice } from "@/lib/trip-device";
import { useBackButton } from "@/lib/use-back-button";
import { CROWD_SIZE, useFakeCrowd } from "@/lib/use-fake-crowd";
import { useNotice, type Notice as RoomNotice } from "@/lib/use-notice";
import { useRoomMeetup } from "@/lib/use-room-meetup";
import { useRoomNews } from "@/lib/use-room-news";
import { ChatPanel } from "./chat-panel";
import { ConvoyInvites } from "./convoy";
import { DirectionsPanel } from "./directions-panel";
import { Icon, IconButton, MapButton } from "./icon";
import { InvitePanel } from "./invite-panel";
import { MeetingPoint } from "./meeting-point";
import { MeetupPlan, MeetupVote, MeetupVoteBanner } from "./meetup";
import { MemberList } from "./member-list";
import { NavigationOverlay } from "./navigation-overlay";
import { PinCard } from "./pin-card";
import { PinForm, type PinTarget } from "./pin-form";
import { PinList } from "./pin-list";
import { PollForm } from "./poll-form";
import { Polls } from "./polls";
import { PushOffer } from "./push-settings";
import { RoomMap, type MapFocus, type MapPerson, type MapSuggestions } from "./room-map";
import { RoomOptions } from "./room-options";
import { ShareControls } from "./share-controls";
import { SosBanners, SosButton } from "./sos";
import { StopCard } from "./stop-finder";
import { TestTools } from "./test-tools";
import { BackButton, ErrorText, TextButton } from "./ui";

const HEADER_HEIGHT = 60;
/** Sheet heights: the sharing switch, half the screen, nearly all of it. */
const PEEK_HEIGHT = 112;
const HALF = 0.45;
const FULL = 0.88;
/** An older position isn't where you are any more: ask the phone again before planning a route. */
const USE_FIX_FOR_MS = 60_000;
/** Wait, buzz, pause… (ms): hard to mistake for a message. */
const SOS_VIBRATION = [0, 500, 250, 500, 250, 500];
/** How close the map follows you. */
const NAV_ZOOM = { car: 17, walk: 18, bike: 18 };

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
  startInChat,
  refresh,
}: {
  room: Room;
  members: MemberWithProfile[];
  userId: string;
  /** Opened from a chat notification. */
  startInChat: boolean;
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
  const sheetScroll = useRef<BottomSheetScrollViewMethods>(null);
  const [sheetIndex, setSheetIndex] = useState(1);
  /** Where the sheet starts: lowered when it comes back after navigating. */
  const [sheetStart, setSheetStart] = useState(1);
  const [crowd, setCrowd] = useState(false);
  const [panel, setPanel] = useState<OpenPanel | null>(startInChat ? { kind: "chat" } : null);
  const [placing, setPlacing] = useState(false);
  const { notice, notify, dismiss } = useNotice();
  /** For the code shared with the website. */
  const tell = useCallback<Notify>(
    (message, _tone, detail) => notify(detail ? `${message}. ${detail}` : message),
    [notify],
  );
  const closePanel = useCallback(() => setPanel(null), []);
  const openChat = useCallback(() => setPanel({ kind: "chat" }), []);
  useOpenRoom(room.id, openChat);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(id);
  }, []);

  // Tells the others that the ~500 m area is on purpose.
  const sharesArea = share?.approximate ?? false;
  useEffect(() => updatePresence({ approximate: sharesArea || undefined }), [sharesArea, updatePresence]);

  // A locked phone can't publish its battery, so it's also stored with the position.
  const battery = useBattery(sharing);
  useEffect(() => updatePresence({ battery: battery ?? undefined }), [battery, updatePresence]);
  const batteries = useMemo(() => {
    const out: Record<string, BatteryInfo> = {};
    for (const l of Object.values(received)) if (l.battery) out[l.userId] = l.battery;
    for (const [id, p] of Object.entries(presence)) if (p.battery) out[id] = p.battery;
    if (battery) out[userId] = battery;
    return out;
  }, [received, presence, battery, userId]);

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
        const shared = m.is_sharing || (isMe && sharing) ? locations[m.user_id] : undefined;
        const sos = isMe ? undefined : live.sos[m.user_id];
        const location = locationWithSos(m.user_id, shared, sos);
        if (!location) return [];
        return [
          {
            userId: m.user_id,
            name: m.profile?.display_name ?? "Unknown",
            color: m.profile?.avatar_color ?? FALLBACK_COLOR,
            isMe,
            approximate: approximate.has(m.user_id),
            sos: sos !== undefined,
            battery: shared && batteries[m.user_id],
            location,
          },
        ];
      }),
    [members, locations, live.sos, batteries, approximate, sharing, userId],
  );
  const fakes = useFakeCrowd(crowd ? CROWD_SIZE : 0, people[0]?.location ?? null);
  const shown = useMemo(() => [...people, ...fakes], [people, fakes]);

  const snapPoints = useMemo(
    () => [PEEK_HEIGHT + insets.bottom, Math.round(height * HALF), Math.round(height * FULL)],
    [insets.bottom, height],
  );

  const lowerSheet = (to: number) => {
    const index = Math.min(sheetIndex, to);
    if (index === sheetIndex) return;
    sheet.current?.snapToIndex(index);
    // Straight away, so the map flies to the middle of what will be left.
    setSheetIndex(index);
  };
  const showOnMap = (kind: "member" | "pin" | "suggestion", id: string) => {
    // A fully open sheet hides the map, and a card needs the space of a half open one.
    lowerSheet(kind === "member" ? 1 : 0);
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

  // --- Directions and navigation ---
  const memberIds = useMemo(() => members.map((m) => m.user_id), [members]);
  const trip = useTrip({
    roomId: room.id,
    userId,
    memberIds,
    live,
    now,
    sharing,
    approximate: sharesArea,
    myPosition: sharing && fix && now - fix.at < USE_FIX_FOR_MS ? fix : null,
    nameOf,
    device: phoneDevice,
    notify: tell,
  });
  const { directions, ready, finder, etas, convoy, navigation } = trip;
  const planning = directions.state.status !== "idle";
  const [following, setFollowing] = useState(true);
  const [overviewNonce, setOverviewNonce] = useState(0);
  const [footerHeight, setFooterHeight] = useState(0);

  /** Directions are at the top of the sheet; lower it to show the route. */
  const showRoute = () => {
    setPlacing(false);
    sheetScroll.current?.scrollTo({ y: 0, animated: false });
    lowerSheet(0);
  };
  const startDirections = (pin: Pin) => {
    trip.directionsTo(pin);
    showRoute();
  };
  const startNavigation = () => {
    setPlacing(false);
    setFollowing(true);
    setOverviewNonce(0);
    setSheetStart(0);
    setSheetIndex(0);
    navigation.start();
  };
  useBackButton(panel ? null : navigation.active ? navigation.stop : planning ? directions.close : null);

  // --- SOS ---
  const showSos = (id: string) => {
    setPanel(null);
    setVotePopup(false);
    // While navigating, stop following you to show them.
    setFollowing(false);
    showOnMap("member", id);
  };
  const sos = useSos({
    roomId: room.id,
    userId,
    memberIds,
    nameOf,
    live,
    locate: locateForSos,
    travelsWithYou: true,
    notify: tell,
    onRaised: (alert) => {
      Vibration.vibrate(SOS_VIBRATION);
      // The red banner is on the map; don't let a chat or a form hide it.
      if (panel === null && !voteOpen) return;
      Alert.alert(`${alert.name} sent an SOS`, "Their location is on the map.", [
        { text: "Close", style: "cancel" },
        { text: "Show", onPress: () => showSos(alert.userId) },
      ]);
    },
  });
  const inSos = useMemo(() => new Set(sos.others.map((a) => a.userId)), [sos.others]);
  const sosBanners = (
    <SosBanners
      mine={sos.mine}
      delivered={sos.delivered}
      others={sos.others}
      myPosition={sharing ? (locations[userId] ?? null) : null}
      now={now}
      onSafe={() => void sos.cancel()}
      onShow={showSos}
    />
  );
  const sosButton = sos.mine ? null : <SosButton stays={live.sosAvailable} onSend={sos.send} />;

  // "Until I arrive": sharing ends by itself.
  const stopsHere = navigation.arrived && (share?.untilArrival ?? false);
  useEffect(() => {
    if (!stopsHere) return;
    void finishSharing(room.id).then(() => {
      if (!getShares().some((s) => s.roomId === room.id)) notify("You've arrived, so location sharing is off.");
      return refresh();
    });
  }, [stopsHere, room.id, notify, refresh]);

  const headingTo = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(etas).map(([id, eta]) => [
          id,
          { title: pins.find((p) => p.id === eta.pinId)?.title ?? "a pin", arriveAt: eta.arriveAt },
        ]),
      ),
    [etas, pins],
  );
  const onTheWayTo = (pinId: string) =>
    Object.entries(etas).flatMap(([id, eta]) =>
      eta.pinId === pinId ? [{ userId: id, ...authorOf(id), arriveAt: eta.arriveAt }] : [],
    );

  const found = finder.state.status === "ready" ? finder.state : null;
  const suggestions = useMemo<MapSuggestions | null>(
    () =>
      found && trip.canAddStop
        ? { items: found.result.suggestions, target: found.result.target, nonce: found.nonce }
        : null,
    [found, trip.canAddStop],
  );

  // --- Meetup ---
  const travellers = useMemo(
    () => people.map((p) => ({ userId: p.userId, lat: p.location.lat, lng: p.location.lng })),
    [people],
  );
  const colorOf = useCallback((id: string) => authorOf(id).color, [authorOf]);
  const meetup = useRoomMeetup({
    room,
    userId,
    live,
    memberIds,
    people: travellers,
    colorOf,
    hidden: planning,
    now,
    notify: tell,
  });
  const { voting, place: meetingAt, popupOpen: votePopup, setPopupOpen: setVotePopup } = meetup.vote;
  const voteOpen = voting !== null && votePopup && !navigation.active && panel === null;

  const pinMeetingPlace = async (place: MeetPlace, category: MeetCategory) => {
    try {
      const pin = await createMeetingPin(room.id, place, category);
      applyPin(pin);
      showOnMap("pin", pin.id);
      notify(`Pinned ${pin.title} for everyone.`);
    } catch (err) {
      notify(friendlyError(err));
    }
  };
  const askWhereToMeet = async (places: MeetPlace[], category: MeetCategory) => {
    try {
      (await startMeetup(room.id, places, category)).forEach(applyPin);
    } catch (err) {
      notify(friendlyError(err));
    }
    live.reloadPolls();
  };
  const directionsToMeetup = (place: Pin, pickUps: string[]) => {
    const stops = pickUps.flatMap((id) => {
      const at = travellers.find((p) => p.userId === id);
      return at ? [pickUpStop(id, nameOf(id), at)] : [];
    });
    trip.directionsTo(place, meetup.mode, stops);
    showRoute();
  };

  const others = useMemo(
    () =>
      people
        .filter((p) => !p.isMe && freshness(p.location.updatedAt, Date.now()) !== "stale")
        .map(({ userId, location: { lat, lng, accuracy } }) => ({ userId, lat, lng, accuracy })),
    [people],
  );
  const chatOpen = panel?.kind === "chat";
  const { unread } = useRoomNews({
    live,
    people: others,
    userId,
    nameOf,
    chatOpen,
    openChat,
    navigating: navigation.active,
    notify,
  });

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

  const [noticeHeight, setNoticeHeight] = useState(0);

  const reportToRoom = async (text: string) => {
    try {
      await send(text);
      notify(`Sent to the chat: ${text}`);
    } catch (err) {
      notify(friendlyError(err));
    }
  };

  return (
    <View className="flex-1 bg-background">
      {/* With a panel open or while navigating, swiping back would leave the whole room. */}
      <Stack.Screen options={{ gestureEnabled: panel === null && !voteOpen && !navigation.active }} />
      <RoomMap
        people={shown}
        pins={pins}
        now={now}
        focus={focus}
        // With the sheet fully open the map is hidden anyway, so frame for the half-open one.
        insets={{ top: insets.top + HEADER_HEIGHT, bottom: snapPoints[Math.min(sheetIndex, 1)] }}
        placing={placing}
        route={ready && { coordinates: ready.route.coordinates, nonce: ready.nonce }}
        trips={meetup.mapTrips}
        suggestions={suggestions}
        navigation={
          navigation.active
            ? {
                puck: navigation.view.puck,
                following,
                travelled: navigation.view.travelled,
                ahead: navigation.view.remaining,
                zoom: NAV_ZOOM[directions.mode],
                overviewNonce,
                footerHeight,
              }
            : null
        }
        onPick={pickSpot}
        onInterrupt={() => setFollowing(false)}
        suggestionCard={(stop, onClose) => (
          <StopCard
            stop={stop}
            adding={trip.addingStopId === stop.id}
            disabled={trip.addingStopId !== null}
            onAdd={() => {
              if (found) void trip.addStop(stop, found.category).then(onClose);
            }}
            onClose={onClose}
          />
        )}
        pinCard={(pin, onClose) => (
          <PinCard
            pin={pin}
            authorName={nameOf(pin.owner_id)}
            isMine={pin.owner_id === userId}
            canDelete={pin.owner_id === userId || (isOwner && pin.visibility === "room")}
            onTheWay={onTheWayTo(pin.id)}
            reactions={live.reactionsAvailable ? (reactionsByPin.get(pin.id) ?? []) : undefined}
            now={now}
            onReact={(emoji, on) => react(pin, emoji, on)}
            onDirections={() => {
              onClose();
              startDirections(pin);
            }}
            onEdit={() => setPanel({ kind: "pin", target: { pin } })}
            onDelete={() => askToDelete(pin)}
            onClose={onClose}
          />
        )}
        top={
          navigation.active ? null : placing ? (
            <>
              {sosBanners}
              <View
                accessibilityLiveRegion="polite"
                className="flex-row items-center gap-3 rounded-2xl bg-card px-4 shadow-md"
              >
                <Text className="flex-1 text-base font-semibold text-card-foreground">
                  Tap the map where the pin goes
                </Text>
                <TextButton onPress={() => setPlacing(false)}>Cancel</TextButton>
              </View>
            </>
          ) : (
            <>
              {sosBanners}
              {voting && !votePopup && (
                <MeetupVoteBanner poll={voting} memberCount={members.length} onOpen={() => setVotePopup(true)} />
              )}
              <ConvoyInvites
                invites={convoy.invites}
                onJoin={(id) => {
                  convoy.join(id);
                  showRoute();
                }}
                onDismiss={convoy.dismiss}
              />
            </>
          )
        }
        messageHeight={notice ? noticeHeight : 0}
        actions={
          <>
            {sosButton}
            <View className="flex-row gap-2">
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
            </View>
          </>
        }
      />

      {navigation.active ? (
        <NavigationOverlay
          trip={trip}
          now={now}
          following={following}
          footerHeight={footerHeight}
          notice={
            <>
              {sosBanners}
              {notice && <NoticeBar notice={notice} onDismiss={dismiss} />}
            </>
          }
          sosButton={sosButton}
          who={authorOf}
          onFooterHeight={setFooterHeight}
          onReport={live.chatAvailable ? reportToRoom : undefined}
          onRecenter={() => setFollowing(true)}
          onOverview={() => {
            setFollowing(false);
            setOverviewNonce((n) => n + 1);
          }}
          onExit={navigation.stop}
        />
      ) : (
        <>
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
            index={sheetStart}
            snapPoints={snapPoints}
            enableDynamicSizing={false}
            onChange={setSheetIndex}
            backgroundStyle={{ backgroundColor: theme.card }}
            handleIndicatorStyle={{ backgroundColor: theme.stale }}
          >
            <BottomSheetScrollView
              ref={sheetScroll}
              contentContainerStyle={{ gap: 20, paddingHorizontal: 16, paddingBottom: insets.bottom + 24 }}
            >
              {planning && (
                <DirectionsPanel
                  trip={trip}
                  now={now}
                  onStart={startNavigation}
                  onShowStop={(stop) => showOnMap("suggestion", stop.id)}
                />
              )}
              <ShareControls
                roomId={room.id}
                userId={userId}
                share={share}
                sharingInRoom={members.some((m) => m.user_id === userId && m.is_sharing)}
                now={now}
                refresh={refresh}
              />
              <PushOffer />
              <ErrorText>{loadError}</ErrorText>
              {meetingAt && !planning && (
                <MeetupPlan
                  meetup={meetup}
                  place={meetingAt}
                  notOnMap={memberIds.filter((id) => !people.some((p) => p.userId === id))}
                  now={now}
                  userId={userId}
                  who={authorOf}
                  onDirections={(pickUps) => directionsToMeetup(meetingAt, pickUps)}
                />
              )}
              <MemberList
                members={members}
                userId={userId}
                locations={locations}
                online={online}
                approximate={approximate}
                headingTo={headingTo}
                inSos={inSos}
                batteries={batteries}
                places={pins}
                now={now}
                onFocus={(id) => showOnMap("member", id)}
                onRemove={isOwner ? askToRemove : undefined}
              />
              <MeetingPoint
                people={people.map((p) => ({
                  userId: p.userId,
                  name: p.isMe ? "you" : p.name,
                  lat: p.location.lat,
                  lng: p.location.lng,
                }))}
                voteRunning={voting !== null}
                onPin={pinMeetingPlace}
                onAsk={live.pollsAvailable ? askWhereToMeet : undefined}
              />
              {live.pollsAvailable && (
                <Polls
                  polls={live.polls.filter((p) => !isMeetup(p))}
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
        </>
      )}

      {notice && !navigation.active && (
        <View
          className="absolute inset-x-3"
          style={{ top: insets.top + HEADER_HEIGHT + 4, zIndex: 10, elevation: 10 }}
          onLayout={(e) => setNoticeHeight(e.nativeEvent.layout.height)}
        >
          <NoticeBar notice={notice} onDismiss={dismiss} />
        </View>
      )}

      {voteOpen && (
        <MeetupVote
          meetup={meetup}
          poll={voting}
          pins={pins}
          people={travellers}
          memberCount={members.length}
          userId={userId}
          who={authorOf}
          onShow={(id) => {
            setVotePopup(false);
            showOnMap("pin", id);
          }}
        />
      )}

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
function NoticeBar({ notice, onDismiss }: { notice: RoomNotice; onDismiss: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLiveRegion="polite"
      accessibilityHint={notice.action ? undefined : "Dismisses this message"}
      onPress={() => {
        onDismiss();
        notice.action?.onPress();
      }}
      className="min-h-12 flex-row items-center gap-3 rounded-2xl bg-foreground px-4 py-2 active:opacity-80"
    >
      <Text className="flex-1 text-sm font-medium text-background" numberOfLines={3}>
        {notice.text}
      </Text>
      {notice.action && <Text className="text-sm font-bold text-background underline">{notice.action.label}</Text>}
    </Pressable>
  );
}
