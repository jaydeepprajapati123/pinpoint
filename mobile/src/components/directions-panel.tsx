import { formatArrival, formatDistance, formatDuration } from "@pinpoint/core/directions";
import type { TravelMode } from "@pinpoint/core/routing/types";
import type { Trip } from "@pinpoint/core/use-trip";
import type { StopSuggestion } from "@pinpoint/core/stops/types";
import Navigation2 from "lucide-react-native/icons/navigation-2";
import X from "lucide-react-native/icons/x";
import { useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { ConvoyLead } from "./convoy";
import { Icon, IconButton } from "./icon";
import { ModeChips } from "./mode-chips";
import { RouteWeather } from "./route-weather";
import { StepList } from "./step-list";
import { StopFinder } from "./stop-finder";
import { StopNumber } from "./stop-number";
import { Button, ErrorText, Hint, TextButton } from "./ui";

/** Your route to a pin. The first rows stay visible when the sheet is lowered: time, distance and Start. */
export function DirectionsPanel({
  trip,
  now,
  onStart,
  onShowStop,
}: {
  trip: Trip;
  now: number;
  onStart: () => void;
  /** Show a suggested stop on the map. */
  onShowStop: (stop: StopSuggestion) => void;
}) {
  const { directions, ready, finder, convoy } = trip;
  const { state, mode } = directions;
  const [showSteps, setShowSteps] = useState(false);
  if (state.status === "idle") return null;

  return (
    <View accessibilityLabel="Directions" className="gap-4">
      <View className="min-h-14 flex-row items-center gap-2">
        <View className="flex-1">
          {ready ? (
            <Text className="text-xl font-bold text-live" numberOfLines={1}>
              {formatDuration(ready.route.durationS)}
              <Text className="text-base font-medium text-muted-foreground">
                {" "}
                ({formatDistance(ready.route.distanceM)})
              </Text>
            </Text>
          ) : state.status === "error" ? (
            <Text className="text-base font-semibold text-foreground">Couldn&apos;t get the route</Text>
          ) : (
            <View accessibilityLiveRegion="polite" className="flex-row items-center gap-2">
              <ActivityIndicator size="small" />
              <Text className="text-base text-muted-foreground">
                {state.status === "locating" ? "Finding your location…" : "Getting the route…"}
              </Text>
            </View>
          )}
          <Text className="text-sm text-muted-foreground" numberOfLines={1}>
            To {state.target.title}
          </Text>
        </View>
        {ready && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Start navigation"
            onPress={onStart}
            className="h-12 flex-row items-center gap-2 rounded-full bg-primary px-5 active:opacity-80"
          >
            <Icon as={Navigation2} size={18} color="primary-foreground" />
            <Text maxFontSizeMultiplier={1.3} className="text-base font-bold text-primary-foreground">
              Start
            </Text>
          </Pressable>
        )}
        <IconButton icon={X} label="Close directions" onPress={directions.close} />
      </View>

      <ModeChips mode={mode} onChange={(next: TravelMode) => directions.setMode(next)} />

      {state.status === "error" && (
        <View className="gap-3">
          <ErrorText>{state.message}</ErrorText>
          <Button variant="secondary" onPress={directions.refresh}>
            Try again
          </Button>
        </View>
      )}

      {ready && (
        <>
          <View className="flex-row flex-wrap items-center justify-between gap-x-6">
            <Text className="text-sm text-muted-foreground">
              Arrive around {formatArrival(ready.route.durationS, now)}
            </Text>
            <View className="flex-row gap-6">
              <TextButton onPress={() => setShowSteps((on) => !on)}>{showSteps ? "Hide steps" : "Steps"}</TextButton>
              <TextButton onPress={directions.refresh}>Update</TextButton>
            </View>
          </View>

          {ready.stops.length > 0 && (
            <View accessibilityLabel="Stops on the way" className="rounded-2xl bg-muted py-1 pl-3">
              {ready.stops.map((stop, i) => (
                <View key={stop.pinId} className="flex-row items-center gap-3">
                  <StopNumber>{i + 1}</StopNumber>
                  <Text className="flex-1 text-base text-foreground" numberOfLines={1}>
                    {stop.title}
                  </Text>
                  <IconButton
                    icon={X}
                    label={`Remove ${stop.title} from the route`}
                    color="muted-foreground"
                    onPress={() => directions.removeStop(stop.pinId)}
                  />
                </View>
              ))}
            </View>
          )}

          {showSteps && (
            <View className="rounded-2xl bg-muted p-1">
              <StepList steps={ready.route.steps} />
            </View>
          )}

          <ConvoyLead blocked={convoy.leadBlocked} leading={convoy.leading} onChange={convoy.changeLeading} />
          <RouteWeather coordinates={ready.route.coordinates} durationS={ready.route.durationS} nonce={ready.nonce} />
          <StopFinder
            finder={finder}
            durationS={ready.route.durationS}
            canAdd={trip.canAddStop}
            addingId={trip.addingStopId}
            onShow={onShowStop}
            onAdd={(stop, category) => void trip.addStop(stop, category)}
          />
          <Hint>
            Route by {ready.route.provider} · map data © OpenStreetMap contributors. Check road signs; routes can be out
            of date.
          </Hint>
        </>
      )}
    </View>
  );
}
