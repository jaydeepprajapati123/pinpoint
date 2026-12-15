import { formatDistance } from "@pinpoint/core/directions";
import type { MeetCategory, MeetPlace } from "@pinpoint/core/meet/meet";
import { MEETUP_PLACES } from "@pinpoint/core/meet/meetup";
import { useMeetingPlaces, type MeetPerson } from "@pinpoint/core/meet/use-meeting-places";
import { POLL_MIN_OPTIONS } from "@pinpoint/core/polls";
import Coffee from "lucide-react-native/icons/coffee";
import Utensils from "lucide-react-native/icons/utensils";
import { useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { IconChip } from "./icon";
import { Button, ErrorText, Hint, TextButton } from "./ui";

const CATEGORIES = [
  { category: "coffee", label: "Café", icon: Coffee },
  { category: "food", label: "Restaurant", icon: Utensils },
] as const;

/** Suggests places that keep everyone's trip about equally short, to pin or to vote on. */
export function MeetingPoint({
  people,
  voteRunning,
  onPin,
  onAsk,
}: {
  /** Members on the map right now, you included. */
  people: MeetPerson[];
  /** One vote at a time. */
  voteRunning: boolean;
  onPin: (place: MeetPlace, category: MeetCategory) => Promise<void>;
  /** Ask everyone to vote on these places; undefined when polls aren't available. */
  onAsk: ((places: MeetPlace[], category: MeetCategory) => Promise<void>) | undefined;
}) {
  const { state, search } = useMeetingPlaces(people);
  /** The place being pinned, or "vote". */
  const [busy, setBusy] = useState<string | null>(null);
  const enough = people.length >= 2;

  const run = async (what: string, action: () => Promise<void>) => {
    setBusy(what);
    await action().finally(() => setBusy(null));
  };

  return (
    <View className="gap-3">
      <View className="gap-1">
        <Text accessibilityRole="header" className="text-lg font-bold text-foreground">
          Meet in the middle
        </Text>
        <Hint>
          {enough
            ? `Places that keep the longest trip short for the ${people.length} people on the map.`
            : "Once two or more people share their location, find a place between you and let everyone vote."}
        </Hint>
      </View>
      {enough && (
        <View accessibilityRole="radiogroup" accessibilityLabel="Kind of place" className="flex-row flex-wrap gap-2">
          {CATEGORIES.map(({ category, label, icon }) => (
            <IconChip
              key={category}
              icon={icon}
              label={label}
              selected={state.status !== "idle" && state.category === category}
              disabled={state.status === "loading"}
              onPress={() => void search(category)}
            />
          ))}
        </View>
      )}

      {state.status === "loading" && (
        <View accessibilityLiveRegion="polite" className="flex-row items-center gap-2">
          <ActivityIndicator size="small" />
          <Hint>Searching OpenStreetMap… this can take up to 20 seconds.</Hint>
        </View>
      )}
      {state.status === "error" && <ErrorText>{state.message}</ErrorText>}
      {state.status === "ready" && state.places.length === 0 && (
        <Hint>Nothing found between you. Try the other category.</Hint>
      )}
      {state.status === "ready" && state.places.length > 0 && (
        <>
          {state.places.map((place) => (
            <View key={place.id} className="min-h-14 flex-row items-center gap-3 rounded-2xl bg-muted py-2 pl-4 pr-3">
              <View className="flex-1">
                <Text className="text-base font-semibold text-foreground" numberOfLines={1}>
                  {place.name}
                </Text>
                <Text className="text-sm text-muted-foreground" numberOfLines={2}>
                  Longest trip {formatDistance(place.maxM)}
                  {place.farthest && ` (${place.farthest})`}
                  {place.detail && ` · ${place.detail}`}
                </Text>
              </View>
              {busy === place.id ? (
                <ActivityIndicator accessibilityLabel={`Pinning ${place.name}`} size="small" />
              ) : (
                busy === null && (
                  <TextButton onPress={() => void run(place.id, () => onPin(place, state.category))}>Pin</TextButton>
                )
              )}
            </View>
          ))}
          {onAsk && state.places.length >= POLL_MIN_OPTIONS && (
            <Button
              pending={busy === "vote"}
              disabled={busy !== null || voteRunning}
              onPress={() => void run("vote", () => onAsk(state.places, state.category))}
            >
              {voteRunning
                ? "A meetup vote is already running"
                : state.places.length > MEETUP_PLACES
                  ? `Ask everyone to vote on the top ${MEETUP_PLACES}`
                  : "Ask everyone to vote on these"}
            </Button>
          )}
          <Hint>Straight-line distances · places from OpenStreetMap</Hint>
        </>
      )}
    </View>
  );
}
