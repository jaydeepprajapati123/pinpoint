"use client";

import { CloudOff, MapPinPlus, MapPinned, X } from "lucide-react";
import { ActionDock } from "./action-dock";
import { MemberAvatar } from "@/components/member-avatar";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { GuestOwnerBanner } from "@/components/account/guest-nudges";
import { useAuth } from "@/components/auth/auth-provider";
import { DirectionsPanel, DirectionsPeek } from "@/components/directions/directions-panel";
import { NAV_FOOTER_HEIGHT, NavigationOverlay } from "@/components/navigation/navigation-overlay";
import { useArrivalAlerts } from "@/hooks/use-arrival-alerts";
import { useBattery } from "@/hooks/use-battery";
import { StopFinder } from "@/components/directions/stop-finder";
import { WeatherAlongRoute } from "@/components/directions/weather-along-route";
import { RoomMap, type MapFocus, type MapPerson, type MapPin } from "@/components/map/room-map-loader";
import type { MapInsets, MapTrips } from "@/components/map/room-map";
import { roomPath } from "@pinpoint/core/room-code";
import { PinDialog, type PinDialogTarget } from "@/components/pins/pin-dialog";
import { PinList } from "@/components/pins/pin-list";
import { Button } from "@/components/ui/button";
import { pickUpStop } from "@pinpoint/core/use-directions";
import { useMeetup } from "@pinpoint/core/use-meetup";
import { useMeetupTrips } from "@pinpoint/core/use-meetup-trips";
import { useTrip } from "@pinpoint/core/use-trip";
import { useLocationSharing } from "@/hooks/use-location-sharing";
import { useNow } from "@/hooks/use-now";
import { useRoomChannel } from "@/hooks/use-room-channel";
import { deleteMessage, sendMessage } from "@pinpoint/core/chat";
import { createMeetingPin } from "@pinpoint/core/meet/pin";
import { isMeetup, startMeetup } from "@pinpoint/core/meet/meetup";
import { addReaction, removeReaction, summarizeReactions } from "@pinpoint/core/reactions";
import { notify } from "@/lib/notify";
import { browserDevice } from "@/lib/trip-device";
import { loadApproximate, loadShareTimer, saveApproximate, saveShareTimer } from "@/lib/share-settings";
import { shareTimerExpired, type ShareTimer } from "@pinpoint/core/share-timer";
import { friendlyError } from "@pinpoint/core/errors";
import { freshness } from "@pinpoint/core/geo/freshness";
import { geolocationErrorMessage, getCurrentPosition, isGeolocationError } from "@/lib/geo/geolocation";
import type { SosAlert } from "@pinpoint/core/presence";
import { setSharing, type MemberLocation } from "@pinpoint/core/locations";
import { createPin, deletePin, updatePin, type Pin } from "@pinpoint/core/pins";
import type { TravelMode } from "@pinpoint/core/routing/types";
import type { StopSuggestion } from "@pinpoint/core/stops/types";
import type { MemberWithProfile } from "@pinpoint/core/rooms";
import type { Room } from "@pinpoint/core/database.types";
import { cn } from "@/lib/utils";
import { BottomSheet, useIsDesktop, type SheetSnap } from "./bottom-sheet";
import { ConfirmDialog } from "./confirm-dialog";
import { ChatPanel } from "./chat-panel";
import { ConvoyInvites, ConvoyLeadToggle } from "./convoy";
import { MeetingPoint } from "./meeting-point";
import { MeetupDialog, MeetupPlan, MeetupVoteBanner } from "./meetup";
import { PollsSection } from "./polls-section";
import { MemberList } from "./member-list";
import { RoomHeader } from "./room-header";
import { ShareToggle } from "./share-toggle";
import { MySosBanner, SosAlerts, SosButton, type ActiveSos } from "./sos";

const FALLBACK_COLOR = "#64748b";

/** The room once joined: live map, sharing toggle and member list. */
export function LiveRoom({
  room,
  members,
  currentUserId,
  refresh,
}: {
  room: Room;
  members: MemberWithProfile[];
  currentUserId: string;
  refresh: () => Promise<void>;
}) {
  const isOwner = room.owner_id === currentUserId;
  const auth = useAuth();
  const isGuest = auth.status === "ready" && auth.account?.isGuest === true;
  const sharing = members.find((m) => m.user_id === currentUserId)?.is_sharing ?? false;
  const live = useRoomChannel(room.id, currentUserId);
  const { updatePresence } = live;
  const now = useNow(1000);
  const [focus, setFocus] = useState<MapFocus>(null);
  const [placing, setPlacing] = useState(false);
  const [pinDialog, setPinDialog] = useState<PinDialogTarget | null>(null);
  const [deleting, setDeleting] = useState<Pin | null>(null);
  const isDesktop = useIsDesktop();
  const [snap, setSnap] = useState<SheetSnap>("half");
  /** Map padding for the floating UI, updated when the sheet settles. */
  const [sheetHeight, setSheetHeight] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);

  // Approximate mode: positions are blurred to a ~500 m grid on this device before they're sent.
  const [approximate, setApproximate] = useState(() =>
    typeof window === "undefined" ? false : loadApproximate(room.id),
  );
  const changeApproximate = useCallback(
    (on: boolean) => {
      setApproximate(on);
      saveApproximate(room.id, on);
      toast(on ? "The room now sees only a ~500 m area around you." : "The room now sees your exact position.");
    },
    [room.id],
  );

  const { fix, error: locationError } = useLocationSharing({
    roomId: room.id,
    enabled: sharing,
    approximate,
    onPermissionDenied: () => {
      toast.error(geolocationErrorMessage({ code: 1 }));
      setSharing(room.id, currentUserId, false)
        .then(refresh)
        .catch((err) => toast.error(friendlyError(err)));
    },
  });

  // Your own marker follows the device directly instead of waiting for the round trip.
  const locations = useMemo<Record<string, MemberLocation>>(() => {
    if (!fix) return live.locations;
    const stored = live.locations[currentUserId];
    const mine: MemberLocation = {
      userId: currentUserId,
      lat: fix.lat,
      lng: fix.lng,
      accuracy: fix.accuracy,
      heading: fix.heading,
      speed: fix.speed,
      updatedAt: Math.max(fix.at, stored?.updatedAt ?? 0),
    };
    return { ...live.locations, [currentUserId]: mine };
  }, [live.locations, fix, currentUserId]);

  // Someone's SOS shows where they are even if they aren't sharing, unless their live position is newer.
  const sosAlerts = useMemo<ActiveSos[]>(
    () =>
      members.flatMap((m) => {
        const sos = m.user_id === currentUserId ? undefined : live.presence[m.user_id]?.sos;
        return sos ? [{ userId: m.user_id, name: m.profile?.display_name ?? "Someone", sos }] : [];
      }),
    [members, live.presence, currentUserId],
  );
  const sosUsers = useMemo(() => new Set(sosAlerts.map((a) => a.userId)), [sosAlerts]);
  const sosLocations = useMemo(() => {
    const out: Record<string, MemberLocation> = {};
    for (const { userId, sos } of sosAlerts) {
      out[userId] = {
        userId,
        lat: sos.lat,
        lng: sos.lng,
        accuracy: sos.accuracy,
        heading: null,
        speed: null,
        updatedAt: sos.at,
      };
    }
    return out;
  }, [sosAlerts]);

  // A live position from someone the member list says isn't sharing means we missed their
  // "sharing on" change (e.g. during a reconnect). Reload the members once to catch up.
  const missedSharingChange = members.some(
    (m) => !m.is_sharing && m.user_id !== currentUserId && live.locations[m.user_id] !== undefined,
  );
  useEffect(() => {
    if (missedSharingChange) void refresh();
  }, [missedSharingChange, refresh]);

  const people = useMemo<MapPerson[]>(
    () =>
      members.flatMap((m) => {
        const shared = m.is_sharing ? locations[m.user_id] : undefined;
        const sos = sosLocations[m.user_id];
        const location = sos && (!shared || sos.updatedAt > shared.updatedAt) ? sos : shared;
        if (!location) return [];
        return [
          {
            userId: m.user_id,
            name: m.profile?.display_name ?? "Unknown",
            color: m.profile?.avatar_color ?? FALLBACK_COLOR,
            isMe: m.user_id === currentUserId,
            location,
          },
        ];
      }),
    [members, locations, sosLocations, currentUserId],
  );

  const authorName = useCallback(
    (userId: string) => members.find((m) => m.user_id === userId)?.profile?.display_name ?? "Unknown",
    [members],
  );

  // Route from your live position when you're sharing; otherwise the browser is asked for it once.
  const myPosition = sharing ? (locations[currentUserId] ?? null) : null;
  const memberIds = useMemo(() => members.map((m) => m.user_id), [members]);
  const trip = useTrip({
    roomId: room.id,
    userId: currentUserId,
    memberIds,
    live,
    now,
    sharing,
    approximate,
    myPosition,
    nameOf: authorName,
    device: browserDevice,
    notify,
  });
  const { directions, ready, finder, canAddStop, etas, convoy } = trip;
  const navActive = trip.navigation.active;
  const navRoute = trip.navigation.route;

  const headingTo = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(etas).map(([userId, eta]) => [
          userId,
          { title: live.pins.find((p) => p.id === eta.pinId)?.title ?? "a pin", arriveAt: eta.arriveAt },
        ]),
      ),
    [etas, live.pins],
  );

  const reactionsByPin = useMemo(
    () => summarizeReactions(live.reactions, currentUserId, authorName),
    [live.reactions, currentUserId, authorName],
  );

  const mapPins = useMemo<MapPin[]>(
    () =>
      live.pins.map((pin) => {
        const isMine = pin.owner_id === currentUserId;
        const onTheWay = Object.entries(etas)
          .filter(([, eta]) => eta.pinId === pin.id)
          .map(([userId, eta]) => {
            const member = members.find((m) => m.user_id === userId);
            return {
              userId,
              name: member?.profile?.display_name ?? "Unknown",
              color: member?.profile?.avatar_color ?? FALLBACK_COLOR,
              arriveAt: eta.arriveAt,
            };
          })
          .sort((a, b) => a.arriveAt - b.arriveAt);
        return {
          pin,
          authorName: authorName(pin.owner_id),
          isMine,
          canDelete: isMine || (isOwner && pin.visibility === "room"),
          onTheWay,
          reactions: live.reactionsAvailable ? (reactionsByPin.get(pin.id) ?? []) : undefined,
        };
      }),
    [live.pins, authorName, currentUserId, isOwner, etas, members, live.reactionsAvailable, reactionsByPin],
  );

  // "Aarav arrived at Café": other members with a current position, against every pin you can see.
  const fencePeople = useMemo(
    () =>
      people
        .filter((p) => !p.isMe && freshness(p.location.updatedAt, now) !== "stale")
        .map((p) => ({ userId: p.userId, lat: p.location.lat, lng: p.location.lng, accuracy: p.location.accuracy })),
    [people, now],
  );
  useArrivalAlerts({
    people: fencePeople,
    pins: live.pins,
    nameOf: authorName,
    titleOf: (pinId) => live.pins.find((p) => p.id === pinId)?.title ?? "a pin",
  });

  const pickLocation = (at: { lat: number; lng: number }) => {
    setPlacing(false);
    setPinDialog({ mode: "create", at });
  };

  const [following, setFollowing] = useState(true);
  const [overviewNonce, setOverviewNonce] = useState(0);

  // Timed sharing: turn sharing off when the chosen time runs out, or on arrival.
  const [shareTimer, setShareTimer] = useState<ShareTimer>(() =>
    typeof window === "undefined" ? null : loadShareTimer(room.id),
  );
  const changeShareTimer = useCallback(
    (timer: ShareTimer) => {
      setShareTimer(timer);
      saveShareTimer(room.id, timer);
      if (timer?.kind === "for") toast(`Sharing will stop in ${timer.label}.`);
      else if (timer?.kind === "arrive") toast("Sharing will stop when navigation says you've arrived.");
    },
    [room.id],
  );
  const stoppingShare = useRef(false);
  const stopTimedSharing = useCallback(
    (message: string) => {
      if (stoppingShare.current) return;
      stoppingShare.current = true;
      setShareTimer(null);
      saveShareTimer(room.id, null);
      setSharing(room.id, currentUserId, false)
        .then(refresh)
        .then(() => toast.success(message))
        .catch((err) => toast.error(friendlyError(err)))
        .finally(() => {
          stoppingShare.current = false;
        });
    },
    [room.id, currentUserId, refresh],
  );
  // A timer only applies while sharing; the switch resets it whenever sharing is turned on or off.
  const activeTimer = sharing ? shareTimer : null;
  const timerExpired = shareTimerExpired(activeTimer, now);
  const arrivedWithTimer = activeTimer?.kind === "arrive" && trip.navigation.arrived;
  useEffect(() => {
    if (timerExpired) stopTimedSharing("Your timed sharing ended, so location sharing is off.");
    else if (arrivedWithTimer) stopTimedSharing("You've arrived, so location sharing is off.");
  }, [timerExpired, arrivedWithTimer, stopTimedSharing]);

  // SOS: your exact position goes into presence until you say you're safe; refreshed every 30 s.
  const [mySos, setMySos] = useState<SosAlert | null>(null);
  const sendSos = async () => {
    try {
      const { coords } = await getCurrentPosition();
      const sos: SosAlert = {
        at: Date.now(),
        lat: coords.latitude,
        lng: coords.longitude,
        accuracy: Number.isFinite(coords.accuracy) ? coords.accuracy : null,
      };
      setMySos(sos);
      updatePresence({ sos });
      vibrate(200);
      toast.success("SOS sent. Everyone in the room with it open can see where you are.");
    } catch (err) {
      toast.error(isGeolocationError(err) ? geolocationErrorMessage(err) : friendlyError(err));
    }
  };
  const cancelSos = () => {
    setMySos(null);
    updatePresence({ sos: undefined });
    toast("SOS cancelled. The room was told you're safe.");
  };
  const sosActive = mySos !== null;
  useEffect(() => {
    if (!sosActive) return;
    const id = window.setInterval(() => {
      getCurrentPosition()
        .then(({ coords }) => {
          const sos: SosAlert = {
            at: Date.now(),
            lat: coords.latitude,
            lng: coords.longitude,
            accuracy: Number.isFinite(coords.accuracy) ? coords.accuracy : null,
          };
          setMySos(sos);
          updatePresence({ sos });
        })
        .catch(() => {});
    }, 30_000);
    return () => window.clearInterval(id);
  }, [sosActive, updatePresence]);

  // Battery level rides along in presence while you share your location (where the browser tells us).
  const battery = useBattery(sharing);
  useEffect(() => {
    updatePresence({ battery: battery ?? undefined });
  }, [battery, updatePresence]);
  useEffect(() => {
    updatePresence({ approximate: sharing && approximate ? true : undefined });
  }, [sharing, approximate, updatePresence]);
  const approxUsers = useMemo(
    () =>
      new Set(
        Object.entries(live.presence)
          .filter(([, p]) => p.approximate)
          .map(([userId]) => userId)
          .concat(sharing && approximate ? [currentUserId] : []),
      ),
    [live.presence, sharing, approximate, currentUserId],
  );
  const batteries = useMemo(() => {
    const out: Record<string, { level: number; charging: boolean }> = {};
    for (const [userId, p] of Object.entries(live.presence)) if (p.battery) out[userId] = p.battery;
    if (battery) out[currentUserId] = battery;
    return out;
  }, [live.presence, battery, currentUserId]);

  // Alert loudly the first time each SOS shows up, and say so when it's withdrawn.
  const seenSos = useRef(new Map<string, string>());
  useEffect(() => {
    const current = new Map(sosAlerts.map((a) => [a.userId, a.name]));
    for (const { userId, name } of sosAlerts) {
      if (seenSos.current.has(userId)) continue;
      toast.error(`${name} sent an SOS`, {
        description: "Their location is on the map.",
        duration: 20_000,
        action: { label: "Show", onClick: () => setFocus({ kind: "member", id: userId, nonce: Date.now() }) },
      });
      vibrate([300, 150, 300, 150, 300]);
    }
    for (const [userId, name] of seenSos.current) {
      if (!current.has(userId)) toast.success(`${name} is no longer sending an SOS`);
    }
    seenSos.current = current;
  }, [sosAlerts]);

  // Chat: unread count while closed, and a toast for each new message from someone else.
  const [chatOpen, setChatOpen] = useState(false);
  const [seenMessageId, setSeenMessageId] = useState<string | null>(null);
  const [historySeen, setHistorySeen] = useState(false);
  const lastMessage = live.messages.at(-1);
  // The first messages to arrive are history from before you opened the room: count them as read.
  if (!historySeen && lastMessage) {
    setHistorySeen(true);
    setSeenMessageId(lastMessage.id);
  }
  if (chatOpen && lastMessage && lastMessage.id !== seenMessageId) setSeenMessageId(lastMessage.id);
  const unread = useMemo(() => {
    if (chatOpen) return 0;
    const seenAt = live.messages.findIndex((m) => m.id === seenMessageId);
    return live.messages.slice(seenAt + 1).filter((m) => m.user_id !== currentUserId).length;
  }, [chatOpen, live.messages, seenMessageId, currentUserId]);
  const toastedMessages = useRef<Set<string> | null>(null);
  useEffect(() => {
    // The first batch is history: remember it without announcing.
    if (toastedMessages.current === null) {
      if (live.messages.length === 0) return;
      toastedMessages.current = new Set(live.messages.map((m) => m.id));
      return;
    }
    for (const m of live.messages) {
      if (toastedMessages.current.has(m.id)) continue;
      toastedMessages.current.add(m.id);
      if (m.user_id === currentUserId || chatOpen) continue;
      toast(`${authorName(m.user_id)}: ${m.body.length > 80 ? `${m.body.slice(0, 80)}…` : m.body}`, {
        action: { label: "Open", onClick: () => setChatOpen(true) },
      });
    }
  }, [live.messages, currentUserId, chatOpen, authorName]);
  // Announce polls other people start while you're here.
  const knownPolls = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!live.pollsLoaded) return;
    if (knownPolls.current === null) {
      knownPolls.current = new Set(live.polls.map((p) => p.id));
      return;
    }
    for (const p of live.polls) {
      if (knownPolls.current.has(p.id)) continue;
      knownPolls.current.add(p.id);
      if (p.owner_id === currentUserId) continue;
      if (!isMeetup(p)) toast(`${authorName(p.owner_id)} started a poll: ${p.question}`);
      // A meetup vote pops up by itself, except while you're navigating: then it waits until you're done.
      else if (navActive) toast(`${authorName(p.owner_id)} asked where to meet up. You can vote after navigating.`);
    }
  }, [live.polls, live.pollsLoaded, currentUserId, authorName, navActive]);

  // Meetup: vote on suggested places, then see everyone's way to the chosen one.
  const meetup = useMeetup({
    roomId: room.id,
    roomOwnerId: room.owner_id,
    polls: live.polls,
    pins: live.pins,
    memberIds,
    online: live.online,
    currentUserId,
    now,
    onChanged: live.reloadPolls,
    notify,
  });
  const meetupPeople = useMemo(
    () => people.map((p) => ({ userId: p.userId, lat: p.location.lat, lng: p.location.lng })),
    [people],
  );
  const [meetupMode, setMeetupMode] = useState<TravelMode>("car");
  const [showPaths, setShowPaths] = useState(true);
  const pathsVisible = showPaths && directions.state.status === "idle";
  const meetupTrips = useMeetupTrips(pathsVisible ? meetup.place : null, meetupPeople, meetupMode);

  const chatAuthor = useCallback(
    (userId: string) => {
      const m = members.find((x) => x.user_id === userId);
      return { name: m?.profile?.display_name ?? "Former member", color: m?.profile?.avatar_color ?? FALLBACK_COLOR };
    },
    [members],
  );

  const { trips: roomTrips, key: tripsKey } = meetupTrips;
  const mapTrips = useMemo<MapTrips | null>(
    () =>
      roomTrips && tripsKey
        ? {
            lines: roomTrips.map((t) => ({
              coordinates: t.coordinates,
              colors: t.userIds.map((id) => chatAuthor(id).color),
            })),
            frameKey: tripsKey,
          }
        : null,
    [roomTrips, tripsKey, chatAuthor],
  );
  const meetupDirections = (place: Pin, pickUps: string[]) => {
    const stops = pickUps.flatMap((userId) => {
      const at = meetupPeople.find((p) => p.userId === userId);
      return at ? [pickUpStop(userId, authorName(userId), at)] : [];
    });
    trip.directionsTo(place, meetupMode, stops);
    setSnap("peek");
  };

  const startNavigation = () => {
    setPlacing(false);
    setFollowing(true);
    trip.navigation.start();
  };

  const startDirections = (pin: Pin) => {
    trip.directionsTo(pin);
    // Show the route: keep just the summary and Start button over the map.
    setSnap("peek");
  };

  const mapPeople = useMemo(
    () =>
      (navActive ? people.filter((p) => !p.isMe) : people).map((p) => ({
        ...p,
        battery: batteries[p.userId],
        sos: sosUsers.has(p.userId),
        approximate: approxUsers.has(p.userId),
      })),
    [navActive, people, batteries, sosUsers, approxUsers],
  );

  const insets = useMemo<MapInsets>(
    () =>
      isDesktop
        ? { top: 72, bottom: 0, left: 432 }
        : { top: 72, bottom: Math.min(sheetHeight, Math.round((typeof window === "undefined" ? 800 : window.innerHeight) * 0.5)), left: 0 },
    [isDesktop, sheetHeight],
  );

  const onSheetHeight = useCallback((px: number, settled: boolean) => {
    rootRef.current?.style.setProperty("--map-bottom", `${px}px`);
    rootRef.current?.style.setProperty("--sheet-full", px > window.innerHeight * 0.7 ? "1" : "0");
    if (settled) setSheetHeight(px);
  }, []);

  useEffect(() => {
    if (isDesktop) rootRef.current?.style.setProperty("--map-bottom", "0px");
  }, [isDesktop]);

  const liveCount = members.filter((m) => m.is_sharing && locations[m.user_id]).length;
  const sheetHeader =
    directions.state.status !== "idle" ? (
      <DirectionsPeek state={directions.state} onStart={startNavigation} onClose={directions.close} />
    ) : (
      <RoomSummary
        members={members}
        liveCount={liveCount}
        share={
          <ShareToggle
            roomId={room.id}
            userId={currentUserId}
            sharing={sharing}
            locationError={locationError}
            timer={activeTimer}
            now={now}
            onTimerChange={changeShareTimer}
            approximate={approximate}
            onApproximateChange={changeApproximate}
            onChanged={refresh}
          />
        }
      />
    );

  const dock = (
    <ActionDock
      unread={unread}
      placing={placing}
      onChat={() => setChatOpen(true)}
      onAddPin={() => {
        setPlacing(true);
        setSnap("peek");
      }}
      sos={!mySos ? <SosButton docked onSend={sendSos} /> : null}
    />
  );

  const panelBody = (
    <>
          {directions.state.status !== "idle" && (
            <DirectionsPanel
              state={directions.state}
              mode={directions.mode}
              now={now}
              inSheet={!isDesktop}
              onModeChange={directions.setMode}
              onRefresh={directions.refresh}
              onClose={directions.close}
              onRemoveStop={directions.removeStop}
              onStart={startNavigation}
            >
              {ready && (
                <ConvoyLeadToggle
                  blocked={convoy.leadBlocked}
                  leading={convoy.leading}
                  onToggle={convoy.changeLeading}
                />
              )}
              {ready && (
                <WeatherAlongRoute
                  coordinates={ready.route.coordinates}
                  durationS={ready.route.durationS}
                  nonce={ready.nonce}
                />
              )}
              {ready && (
                <StopFinder
                  state={finder.state}
                  at={finder.at}
                  durationS={ready.route.durationS}
                  canAdd={canAddStop}
                  addingId={trip.addingStopId}
                  onPickCategory={finder.pickCategory}
                  onSetAt={finder.setAt}
                  onRetry={finder.retry}
                  onClear={finder.clear}
                  onFocus={(s) => setFocus({ kind: "suggestion", id: s.id, nonce: Date.now() })}
                  onAdd={(s, category) => void trip.addStop(s, category)}
                />
              )}
            </DirectionsPanel>
          )}
          {isOwner && isGuest && <GuestOwnerBanner roomPath={roomPath(room.code)} />}
          {people.length === 0 && live.pins.length === 0 && !live.loadError && (
            <EmptyHint />
          )}
          {meetup.place && directions.state.status === "idle" && (
            <MeetupPlan
              place={meetup.place}
              trips={roomTrips}
              missing={meetupTrips.missing}
              sharingChecked={meetupTrips.sharingChecked}
              notOnMap={memberIds.filter((id) => !people.some((p) => p.userId === id))}
              loading={meetupTrips.loading}
              error={meetupTrips.error}
              mode={meetupMode}
              now={now}
              currentUserId={currentUserId}
              canManage={meetup.canManage}
              busy={meetup.busy !== null}
              showPaths={showPaths}
              who={chatAuthor}
              onModeChange={setMeetupMode}
              onRefresh={meetupTrips.refresh}
              onTogglePaths={() => setShowPaths((on) => !on)}
              onDirections={(pickUps) => meetup.place && meetupDirections(meetup.place, pickUps)}
              onEnd={meetup.end}
            />
          )}
          <MemberList
            roomId={room.id}
            members={members}
            currentUserId={currentUserId}
            isOwner={isOwner}
            locations={locations}
            online={live.online}
            headingTo={headingTo}
            sosUsers={sosUsers}
            batteries={batteries}
            approxUsers={approxUsers}
            myPosition={myPosition}
            places={live.pins}
            now={now}
            onFocus={(userId) => {
              setFocus({ kind: "member", id: userId, nonce: Date.now() });
              if (!isDesktop) setSnap("half");
            }}
          />
          {directions.state.status === "idle" && members.length >= 2 && (
            <MeetingPoint
              voteRunning={meetup.voting !== null}
              onAsk={
                live.pollsAvailable
                  ? async (places, category) => {
                      try {
                        (await startMeetup(room.id, places, category)).forEach(live.applyPin);
                      } catch (err) {
                        toast.error(friendlyError(err));
                      }
                      live.reloadPolls();
                    }
                  : undefined
              }
              people={people.map((p) => ({ userId: p.userId, name: p.isMe ? "you" : p.name, lat: p.location.lat, lng: p.location.lng }))}
              onPin={async (place, category) => {
                try {
                  const pin = await createMeetingPin(room.id, place, category);
                  live.applyPin(pin);
                  setFocus({ kind: "pin", id: pin.id, nonce: Date.now() });
                  if (!isDesktop) setSnap("half");
                  toast.success(`Pinned ${pin.title} for everyone.`);
                } catch (err) {
                  toast.error(friendlyError(err));
                }
              }}
            />
          )}
          {live.pollsAvailable && (
            <PollsSection
              roomId={room.id}
              polls={live.polls.filter((p) => !isMeetup(p))}
              pins={live.pins}
              currentUserId={currentUserId}
              isOwner={isOwner}
              nameOf={authorName}
              onChanged={live.reloadPolls}
              onFocusPin={(pinId) => {
                setFocus({ kind: "pin", id: pinId, nonce: Date.now() });
                if (!isDesktop) setSnap("half");
              }}
            />
          )}
          <PinList
            pins={live.pins}
            currentUserId={currentUserId}
            authorName={authorName}
            onFocus={(pinId) => {
              setFocus({ kind: "pin", id: pinId, nonce: Date.now() });
              if (!isDesktop) setSnap("half");
            }}
          />
    </>
  );

  return (
    <div ref={rootRef} className="relative h-dvh overflow-hidden bg-muted" style={{ ["--map-bottom" as string]: "0px" }}>
      <section className="absolute inset-0" aria-label="Map">
        <RoomMap
          people={mapPeople}
          pins={mapPins}
          now={now}
          focus={focus}
          placing={placing}
          onPickLocation={pickLocation}
          onEditPin={(pin) => setPinDialog({ mode: "edit", pin })}
          onDeletePin={setDeleting}
          onDirections={startDirections}
          onReact={(pin, emoji, on) => {
            const reaction = { pin_id: pin.id, user_id: currentUserId, emoji };
            live.applyReaction(reaction, on);
            (on ? addReaction(pin.id, emoji) : removeReaction(pin.id, currentUserId, emoji)).catch((err) => {
              live.applyReaction(reaction, !on);
              toast.error(friendlyError(err));
            });
          }}
          route={ready ? { coordinates: ready.route.coordinates, nonce: ready.nonce } : null}
          trips={mapTrips}
          suggestions={
            finder.state.status === "ready"
              ? {
                  items: finder.state.result.suggestions,
                  target: finder.state.result.target,
                  nonce: finder.state.nonce,
                }
              : null
          }
          onAddSuggestion={
            canAddStop && finder.state.status === "ready"
              ? (
                  (category) => (s: StopSuggestion) =>
                    void trip.addStop(s, category)
                )(finder.state.category)
              : null
          }
          insets={insets}
          navigation={
            navActive && navRoute
              ? {
                  puck: trip.navigation.view.puck,
                  following,
                  remaining: trip.navigation.view.remaining,
                  travelled: trip.navigation.view.travelled,
                  zoom: directions.mode === "car" ? 17 : 18,
                  bottomInset: NAV_FOOTER_HEIGHT,
                  overviewNonce,
                }
              : null
          }
          onNavigationInterrupt={() => setFollowing(false)}
        />
      </section>

      <RoomHeader
        room={room}
        isOwner={isOwner}
        memberCount={members.length}
        liveCount={liveCount}
        hidden={navActive}
        avatars={<AvatarStack members={members} />}
      />

      {(sosAlerts.length > 0 || mySos) && (
        <div
          className={cn(
            "pointer-events-none absolute inset-x-0 z-30 flex flex-col items-center gap-1.5 px-3 md:items-start md:pl-[calc(432px+0.5rem)] md:pr-20",
            navActive ? "top-[calc(max(0.75rem,env(safe-area-inset-top))+12rem)]" : "top-[calc(max(0.75rem,env(safe-area-inset-top))+3.5rem)]",
          )}
        >
          {mySos && <MySosBanner sos={mySos} now={now} onCancel={cancelSos} />}
          <SosAlerts
            alerts={sosAlerts}
            me={myPosition}
            now={now}
            onShow={(userId) => {
              setFocus({ kind: "member", id: userId, nonce: Date.now() });
              if (!isDesktop) setSnap("peek");
            }}
          />
        </div>
      )}

      {chatOpen && !navActive && (
        <ChatPanel
          messages={live.messages}
          authorOf={chatAuthor}
          currentUserId={currentUserId}
          isOwner={isOwner}
          available={live.chatAvailable}
          onSend={async (body) => live.applyMessage(await sendMessage(room.id, body))}
          onDelete={async (id) => {
            await deleteMessage(id);
            live.forgetMessage(id);
          }}
          onClose={() => setChatOpen(false)}
        />
      )}

      {!navActive && (
        <div className="pointer-events-none absolute inset-x-0 top-[calc(max(0.75rem,env(safe-area-inset-top))+3.5rem)] z-20 flex flex-col items-center gap-2 px-3 md:items-start md:pl-[calc(432px+0.5rem)]">
          {placing && (
            <div className="map-glass pointer-events-auto flex items-center gap-2 rounded-full py-1.5 pr-1.5 pl-4 text-sm font-medium animate-in fade-in slide-in-from-top-2">
              <MapPinPlus className="size-4 text-primary" aria-hidden />
              Tap the map where the pin goes
              <Button
                size="icon-sm"
                variant="ghost"
                className="rounded-full"
                onClick={() => setPlacing(false)}
                aria-label="Cancel adding a pin"
              >
                <X />
              </Button>
            </div>
          )}
          {meetup.voting && !meetup.popupOpen && (
            <MeetupVoteBanner
              poll={meetup.voting}
              memberCount={members.length}
              onOpen={() => meetup.setPopupOpen(true)}
            />
          )}
          <ConvoyInvites
            invites={convoy.invites}
            onJoin={(leaderId) => {
              convoy.join(leaderId);
              setSnap("peek");
            }}
            onDismiss={convoy.dismiss}
          />
          {live.loadError && <Overlay tone="warning">{live.loadError}</Overlay>}
          {live.status === "offline" && (
            <Overlay>
              <CloudOff className="size-3.5 shrink-0" aria-hidden />
              Reconnecting… positions may be out of date.
            </Overlay>
          )}
        </div>
      )}

      {navActive && navRoute ? (
        <NavigationOverlay
          view={trip.navigation.view}
          route={navRoute.route}
          destinationTitle={navRoute.target.title}
          now={now}
          following={following}
          muted={trip.navigation.muted}
          sharingEta={trip.sharingEta}
          convoy={convoy.status}
          who={chatAuthor}
          onQuickReport={
            live.chatAvailable
              ? async (text) => {
                  try {
                    live.applyMessage(await sendMessage(room.id, text));
                    toast.success(`Sent to the room: ${text}`);
                  } catch (err) {
                    toast.error(friendlyError(err));
                  }
                }
              : undefined
          }
          sos={!mySos ? <SosButton docked onSend={sendSos} /> : null}
          onToggleMute={trip.navigation.toggleMute}
          onRecenter={() => setFollowing(true)}
          onOverview={() => {
            setFollowing(false);
            setOverviewNonce(Date.now());
          }}
          onExit={() => {
            trip.navigation.stop();
            setFollowing(true);
          }}
        />
      ) : isDesktop ? (
        <aside
          className="absolute top-[4.5rem] bottom-4 left-4 z-10 flex w-[400px] flex-col gap-4 overflow-y-auto rounded-3xl border bg-card/95 p-4 shadow-xl backdrop-blur-xl"
          aria-label="Room panel"
        >
          {directions.state.status === "idle" && sheetHeader}
          {panelBody}
          <div className="sticky -bottom-4 z-10 -mx-4 mt-auto -mb-4 border-t border-border/60 bg-card px-4 pt-3 pb-4">{dock}</div>
        </aside>
      ) : (
        <BottomSheet snap={snap} onSnapChange={setSnap} header={sheetHeader} footer={dock} onHeightChange={onSheetHeight}>
          {panelBody}
        </BottomSheet>
      )}

        {meetup.voting && (
          <MeetupDialog
            // Not on top of another dialog, and never while you're navigating.
            open={meetup.popupOpen && !navActive && !pinDialog && !deleting}
            onOpenChange={meetup.setPopupOpen}
            poll={meetup.voting}
            pins={live.pins}
            people={meetupPeople}
            memberCount={members.length}
            everyoneVoted={meetup.everyoneVoted}
            currentUserId={currentUserId}
            canManage={meetup.canManage}
            busy={meetup.busy}
            who={chatAuthor}
            onVote={meetup.toggleVote}
            onDecide={meetup.decide}
            onCancel={meetup.end}
            onShow={(pinId) => {
              meetup.setPopupOpen(false);
              setFocus({ kind: "pin", id: pinId, nonce: Date.now() });
              if (!isDesktop) setSnap("peek");
            }}
          />
        )}

        {pinDialog && (
          <PinDialog
            key={pinDialog.mode === "edit" ? pinDialog.pin.id : `${pinDialog.at.lat},${pinDialog.at.lng}`}
            target={pinDialog}
            onClose={() => setPinDialog(null)}
            onSubmit={async (fields) => {
              const saved =
                pinDialog.mode === "create"
                  ? await createPin(room.id, pinDialog.at, fields)
                  : await updatePin(pinDialog.pin.id, fields);
              live.applyPin(saved);
              if (pinDialog.mode === "create") setFocus({ kind: "pin", id: saved.id, nonce: Date.now() });
            }}
          />
        )}

        <ConfirmDialog
          open={deleting !== null}
          onOpenChange={(open) => !open && setDeleting(null)}
          title={deleting?.owner_id === currentUserId ? "Delete this pin?" : "Remove this pin for everyone?"}
          description={
            deleting?.visibility === "room"
              ? `"${deleting.title}" disappears for everyone in the room. This can't be undone.`
              : `"${deleting?.title ?? ""}" will be deleted. This can't be undone.`
          }
          confirmLabel="Delete"
          destructive
          onConfirm={async () => {
            if (!deleting) return;
            await deletePin(deleting.id);
            live.forgetPin(deleting.id);
          }}
        />
    </div>
  );
}

function AvatarStack({ members }: { members: MemberWithProfile[] }) {
  const shown = members.slice(0, 3);
  const extra = members.length - shown.length;
  return (
    <span className="hidden shrink-0 items-center -space-x-2 min-[380px]:flex" aria-label={`${members.length} members`} role="img">
      {shown.map((m) => (
        <MemberAvatar
          key={m.user_id}
          name={m.profile?.display_name ?? "?"}
          color={m.profile?.avatar_color ?? FALLBACK_COLOR}
          className="size-7 text-[10px] ring-2 ring-card"
        />
      ))}
      {extra > 0 && (
        <span className="flex size-7 items-center justify-center rounded-full bg-muted text-[10px] font-semibold ring-2 ring-card">
          +{extra}
        </span>
      )}
    </span>
  );
}

/** Always-visible top of the room panel: who's here, sharing switch and Add pin. */
function RoomSummary({
  members,
  liveCount,
  share,
}: {
  members: MemberWithProfile[];
  liveCount: number;
  share: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-lg font-semibold tracking-tight">
          {members.length} {members.length === 1 ? "person" : "people"}
        </p>
        <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <span
            className={cn("size-2 rounded-full", liveCount > 0 ? "animate-pulse bg-live" : "bg-muted-foreground/40")}
            aria-hidden
          />
          {liveCount > 0 ? `${liveCount} live on the map` : "No one live yet"}
        </p>
      </div>
      {share}
    </div>
  );
}

function EmptyHint() {
  return (
    <div className="flex items-start gap-3 rounded-2xl bg-accent/60 p-3 text-sm text-accent-foreground">
      <MapPinned className="mt-0.5 size-5 shrink-0" aria-hidden />
      <p>
        No one is sharing yet. Turn on <span className="font-semibold">Share my location</span> to appear on the
        map, or long-press the map to drop a pin.
      </p>
    </div>
  );
}

function Overlay({ children, tone }: { children: ReactNode; tone?: "warning" }) {
  return (
    <p
      className={
        tone === "warning"
          ? "pointer-events-auto flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50/95 px-3.5 py-2 text-xs font-medium text-amber-900 shadow-md backdrop-blur"
          : "map-glass pointer-events-auto flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium text-muted-foreground"
      }
    >
      {children}
    </p>
  );
}

/** Vibrates where allowed; browsers block it until the page has been tapped, so check first. */
function vibrate(pattern: number | number[]) {
  if (typeof navigator === "undefined" || !navigator.userActivation?.hasBeenActive) return;
  navigator.vibrate?.(pattern);
}
