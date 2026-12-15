import { formatArrival, formatDistance, formatDuration } from "@pinpoint/core/directions";
import { howFarText, togetherText } from "@pinpoint/core/meet/text";
import type { Pin } from "@pinpoint/core/pins";
import { tallyPoll, type Poll } from "@pinpoint/core/polls";
import type { TripPerson } from "@pinpoint/core/use-meetup-trips";
import Check from "lucide-react-native/icons/check";
import MapPin from "lucide-react-native/icons/map-pin";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import type { RoomMeetup } from "@/lib/use-room-meetup";
import { Avatars, type Who } from "./avatar";
import { Icon, IconButton } from "./icon";
import { ModeChips } from "./mode-chips";
import { Panel } from "./panel";
import { PinBadge } from "./pin-icon";
import { Button, ErrorText, Hint, TextButton } from "./ui";

const voteCount = (poll: Poll, memberCount: number) => `${poll.votes.length} of ${memberCount} voted`;

/** Opens for the whole room when someone asks where to meet: vote for one of the suggested places. */
export function MeetupVote({
  meetup: { vote: meetup },
  poll,
  pins,
  people,
  memberCount,
  userId,
  who,
  onShow,
}: {
  meetup: RoomMeetup;
  poll: Poll;
  pins: Pin[];
  /** Everyone on the map. */
  people: TripPerson[];
  memberCount: number;
  userId: string;
  who: Who;
  onShow: (pinId: string) => void;
}) {
  const { busy, canManage, everyoneVoted } = meetup;
  const pinById = new Map(pins.map((p) => [p.id, p]));
  const options = tallyPoll(poll, userId, new Set(pinById.keys()));
  const total = options.reduce((sum, o) => sum + o.votes, 0);

  return (
    <Panel title={poll.question} onClose={() => meetup.setPopupOpen(false)}>
      <Text className="text-base text-muted-foreground">
        {poll.owner_id === userId ? "You" : who(poll.owner_id).name} suggested these places.{" "}
        {voteCount(poll, memberCount)}.
      </Text>
      <View accessibilityRole="radiogroup" className="gap-2">
        {options.map((o) => {
          const pin = pinById.get(o.pinId)!;
          return (
            <View key={o.pinId} className="flex-row items-center">
              <Pressable
                accessibilityRole="radio"
                accessibilityLabel={`${pin.title}, ${o.votes} ${o.votes === 1 ? "vote" : "votes"}`}
                accessibilityState={{ checked: o.mine, disabled: busy !== null }}
                disabled={busy !== null}
                onPress={() => meetup.toggleVote(o.pinId)}
                className={`min-h-16 flex-1 flex-row items-center gap-3 overflow-hidden rounded-2xl border-2 bg-muted px-3 py-2 active:opacity-70 ${o.mine ? "border-primary" : "border-transparent"}`}
              >
                <View
                  className="absolute bottom-0 left-0 top-0 bg-accent"
                  style={{ width: `${total > 0 ? (o.votes / total) * 100 : 0}%` }}
                />
                <PinBadge pin={pin} size={32} />
                <View className="flex-1">
                  <Text className="text-base font-semibold text-foreground" numberOfLines={1}>
                    {pin.title}
                  </Text>
                  <Text className="text-sm text-muted-foreground" numberOfLines={2}>
                    {howFarText(pin, people, userId, (id) => who(id).name) ?? pin.message}
                  </Text>
                </View>
                <Avatars userIds={o.voters.slice(0, 3)} who={who} size={24} />
                {busy === o.pinId ? (
                  <ActivityIndicator size="small" />
                ) : (
                  <>
                    {o.mine && <Icon as={Check} size={18} color="primary" />}
                    <Text className="text-base font-bold text-foreground">{o.votes}</Text>
                  </>
                )}
              </Pressable>
              <IconButton icon={MapPin} label={`Show ${pin.title} on the map`} onPress={() => onShow(o.pinId)} />
            </View>
          );
        })}
      </View>
      <View accessibilityLiveRegion="polite">
        <Hint>
          {everyoneVoted
            ? "Everyone has voted. Picking the winner…"
            : canManage
              ? "The vote ends when everyone has voted, or when you end it. Ties go to the fairer place."
              : "You can change your vote until the vote ends. Ties go to the fairer place."}
        </Hint>
      </View>
      {canManage && (
        <Button pending={busy === "decide"} disabled={busy !== null || total === 0} onPress={meetup.decide}>
          End the vote
        </Button>
      )}
      <Button variant="secondary" onPress={() => meetup.setPopupOpen(false)}>
        {options.some((o) => o.mine) ? "Close" : "Vote later"}
      </Button>
      {canManage && (
        <TextButton danger onPress={meetup.end}>
          Call it off
        </TextButton>
      )}
    </Panel>
  );
}

/** Over the map while a vote is running and its panel is closed. */
export function MeetupVoteBanner({
  poll,
  memberCount,
  onOpen,
}: {
  poll: Poll;
  memberCount: number;
  onOpen: () => void;
}) {
  return (
    <View
      accessibilityLiveRegion="polite"
      className="flex-row items-center gap-3 rounded-2xl bg-card px-4 shadow-md"
    >
      <Text className="flex-1 py-2 text-sm text-card-foreground">
        <Text className="font-bold">Meetup vote</Text> · {voteCount(poll, memberCount)}
      </Text>
      <TextButton onPress={onOpen}>Open vote</TextButton>
    </View>
  );
}

/** The chosen place and everyone's way there. */
export function MeetupPlan({
  meetup: { vote: meetup, trips, mode, setMode, showPaths, setShowPaths },
  place,
  notOnMap,
  now,
  userId,
  who,
  onDirections,
}: {
  meetup: RoomMeetup;
  place: Pin;
  /** Members without a position, so without a trip. */
  notOnMap: string[];
  now: number;
  userId: string;
  who: Who;
  /** Directions for you, picking up these people on the way. */
  onDirections: (pickUps: string[]) => void;
}) {
  const nameOf = (id: string) => who(id).name;
  const sorted =
    trips.trips && [...trips.trips].sort((a, b) => b.userIds.length - a.userIds.length || a.durationS - b.durationS);
  const myTrip = trips.trips?.find((t) => t.userIds.includes(userId));
  const pickUps = myTrip?.userIds[0] === userId ? myTrip.userIds.slice(1) : [];

  return (
    <View className="gap-3">
      <View className="flex-row items-center justify-between gap-3">
        <Text accessibilityRole="header" className="flex-1 text-lg font-bold text-foreground" numberOfLines={2}>
          Meeting at {place.title}
        </Text>
        {meetup.canManage && meetup.busy === null && <TextButton onPress={meetup.end}>End meetup</TextButton>}
      </View>

      {showPaths && (
        <>
          <ModeChips mode={mode} onChange={setMode} />
          {trips.loading && !sorted && (
            <View accessibilityLiveRegion="polite" className="flex-row items-center gap-2">
              <ActivityIndicator size="small" />
              <Hint>Finding everyone&apos;s way there…</Hint>
            </View>
          )}
          {!trips.loading && <ErrorText>{trips.error}</ErrorText>}
          {sorted?.map((trip) => (
            <View key={trip.userIds.join()} className="flex-row items-center gap-3 rounded-2xl bg-muted px-3 py-2">
              <Avatars userIds={trip.userIds} who={who} />
              <View className="flex-1">
                <Text className="text-base font-semibold text-foreground">
                  {trip.userIds.map((id) => (id === userId ? "You" : nameOf(id))).join(" + ")}
                  {trip.userIds.length > 1 && <Text className="text-sm text-primary"> · go together</Text>}
                </Text>
                <Text className="text-sm text-muted-foreground">
                  {formatDuration(trip.durationS)} · {formatDistance(trip.distanceM)} · arrives{" "}
                  {formatArrival(trip.durationS, now)}
                </Text>
                {trip.userIds.length > 1 && (
                  <Text className="text-sm text-muted-foreground">{togetherText(trip, userId, nameOf)}</Text>
                )}
              </View>
            </View>
          ))}
          {!trips.sharingChecked && !trips.loading && (
            <Hint>Couldn&apos;t check who can go together right now. Update the paths in a minute to try again.</Hint>
          )}
          {trips.missing.length > 0 && (
            <Hint>No route found for {trips.missing.map((id) => (id === userId ? "you" : nameOf(id))).join(", ")}.</Hint>
          )}
        </>
      )}
      {notOnMap.length > 0 && (
        <Hint>
          {notOnMap.includes(userId)
            ? "Turn on Share my location to add your way there."
            : `Not sharing their location: ${notOnMap.map(nameOf).join(", ")}.`}
        </Hint>
      )}

      <Button onPress={() => onDirections(pickUps)}>
        {pickUps.length > 0 ? `Directions via ${pickUps.map(nameOf).join(", ")}` : "Directions"}
      </Button>
      <View className="flex-row gap-6">
        <TextButton onPress={() => setShowPaths(!showPaths)}>{showPaths ? "Hide paths" : "Show paths"}</TextButton>
        {showPaths && !trips.loading && <TextButton onPress={trips.refresh}>Update paths</TextButton>}
      </View>
    </View>
  );
}
