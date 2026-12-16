import { convoyGapAt, convoyText, type ConvoyStatus } from "@pinpoint/core/convoy";
import { formatArrival, formatDistance, formatDuration } from "@pinpoint/core/directions";
import { formatStepDistance } from "@pinpoint/core/navigation/progress";
import { QUICK_REPORTS } from "@pinpoint/core/navigation/quick-reports";
import type { Trip } from "@pinpoint/core/use-trip";
import ChevronUp from "lucide-react-native/icons/chevron-up";
import Flag from "lucide-react-native/icons/flag";
import LocateFixed from "lucide-react-native/icons/locate-fixed";
import MapIcon from "lucide-react-native/icons/map";
import Volume2 from "lucide-react-native/icons/volume-2";
import VolumeX from "lucide-react-native/icons/volume-x";
import X from "lucide-react-native/icons/x";
import { useState, type ReactNode } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Avatar, type Who } from "./avatar";
import { IconButton, MapButton } from "./icon";
import { MANEUVER_ICON } from "./maneuver-icon";
import { StepList } from "./step-list";
import { Button } from "./ui";

/** Space between the map's buttons and the footer; the map's credits sit in it. */
const CONTROLS_GAP = 36;

/** Turn-by-turn over the map: the next turn at the top, time, distance and arrival at the bottom. */
export function NavigationOverlay({
  trip,
  now,
  following,
  footerHeight,
  notice,
  sosButton,
  who,
  onFooterHeight,
  onReport,
  onRecenter,
  onOverview,
  onExit,
}: {
  trip: Trip;
  now: number;
  /** The map moves along with you. */
  following: boolean;
  footerHeight: number;
  /** SOS alerts and messages from the room, shown under the next turn. */
  notice: ReactNode;
  sosButton: ReactNode;
  who: Who;
  onFooterHeight: (height: number) => void;
  /** Sends an update to the room's chat; undefined when chat isn't available. */
  onReport: ((text: string) => Promise<void>) | undefined;
  onRecenter: () => void;
  onOverview: () => void;
  onExit: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [stepsOpen, setStepsOpen] = useState(false);
  const [sending, setSending] = useState<string | null>(null);
  const { view, route, muted, toggleMute, arrived } = trip.navigation;
  const { progress, speedKmh } = view;

  if (!route) return null;
  if (arrived) {
    return (
      <View className="absolute inset-x-3 gap-4" style={{ bottom: insets.bottom + 12 }}>
        {notice}
        <View
          accessibilityLiveRegion="assertive"
          className="items-center gap-4 rounded-3xl bg-card p-5 shadow-md"
          onLayout={(e) => onFooterHeight(e.nativeEvent.layout.height + insets.bottom + 12)}
        >
          <View className="size-14 items-center justify-center rounded-full bg-nav">
            <Flag size={28} color="white" />
          </View>
          <View className="items-center">
            <Text className="text-xl font-bold text-card-foreground">You&apos;ve arrived</Text>
            <Text className="text-center text-base text-muted-foreground">{route.target.title}</Text>
          </View>
          <Button className="self-stretch" onPress={onExit}>
            Done
          </Button>
        </View>
      </View>
    );
  }

  const ThenIcon = progress?.thenStep && !view.rerouting ? MANEUVER_ICON[progress.thenStep.maneuver] : null;
  return (
    <>
      <View className="absolute inset-x-2 gap-2" style={{ top: insets.top + 4 }} pointerEvents="box-none">
        <View>
          <NextTurn trip={trip} />
          {ThenIcon && (
            <View className="ml-4 flex-row items-center gap-2 self-start rounded-b-2xl bg-nav px-3 pb-2 pt-1">
              <Text className="text-sm font-semibold text-nav-foreground">Then</Text>
              <ThenIcon size={16} color="white" strokeWidth={2.6} />
            </View>
          )}
        </View>
        {trip.convoy.status && <ConvoyStrip status={trip.convoy.status} who={who} />}
        {view.offRoute && !view.rerouting && progress && (
          <View className="self-start rounded-full bg-amber-700 px-3 py-1">
            <Text className="text-sm font-semibold text-white">Off route</Text>
          </View>
        )}
        {notice}
      </View>

      <View
        className="absolute inset-x-3 flex-row items-end justify-between"
        style={{ bottom: footerHeight + CONTROLS_GAP }}
        pointerEvents="box-none"
      >
        <View className="items-start gap-2" pointerEvents="box-none">
          {sosButton}
          {speedKmh !== null && (
            <View
              accessible
              accessibilityLabel={`${speedKmh} kilometres per hour`}
              className="size-14 items-center justify-center rounded-full bg-card shadow-md"
            >
              <Text allowFontScaling={false} className="text-lg font-bold leading-5 text-card-foreground">
                {speedKmh}
              </Text>
              <Text allowFontScaling={false} className="text-[10px] text-muted-foreground">
                km/h
              </Text>
            </View>
          )}
          {!following && <MapButton icon={LocateFixed} label="Re-center" onPress={onRecenter} />}
        </View>
        <View className="gap-2">
          <MapButton
            icon={muted ? VolumeX : Volume2}
            label={muted ? "Turn voice on" : "Turn voice off"}
            onPress={toggleMute}
          />
          <MapButton icon={MapIcon} label="Show the whole route" onPress={onOverview} />
        </View>
      </View>

      <View className="absolute inset-x-0 bottom-0 rounded-t-3xl bg-card shadow-md">
        {stepsOpen && (
          <ScrollView style={{ maxHeight: height * 0.45 }} contentContainerClassName="p-2">
            <StepList steps={route.route.steps} from={progress?.stepIndex ?? 0} />
          </ScrollView>
        )}
        <View
          className="gap-3 px-3 pt-3"
          style={{ paddingBottom: insets.bottom + 12 }}
          onLayout={(e) => onFooterHeight(e.nativeEvent.layout.height)}
        >
          <View className="flex-row items-center gap-1">
            <IconButton icon={X} label="Exit navigation" onPress={onExit} />
            {progress ? (
              // Two lines: side by side, "02:35 PM" and "1 h 25 min" don't fit on a 360 px wide phone.
              <View accessible className="flex-1 items-center">
                <View className="flex-row items-baseline gap-1.5">
                  <Text maxFontSizeMultiplier={1.2} className="shrink-0 text-xl font-bold text-live">
                    {formatArrival(progress.remainingS, now)}
                  </Text>
                  <Text maxFontSizeMultiplier={1.2} className="shrink text-xs text-muted-foreground" numberOfLines={1}>
                    {trip.sharingEta ? "arrival · shared" : "arrival"}
                  </Text>
                </View>
                <Text
                  maxFontSizeMultiplier={1.2}
                  className="text-base font-semibold text-card-foreground"
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  {`${formatDuration(progress.remainingS)} · ${formatDistance(progress.remainingM)} left`}
                </Text>
              </View>
            ) : (
              <Text className="flex-1 text-center text-base text-muted-foreground">Starting navigation…</Text>
            )}
            <View style={stepsOpen ? { transform: [{ rotate: "180deg" }] } : undefined}>
              <IconButton
                icon={ChevronUp}
                label={stepsOpen ? "Hide steps" : "Show all steps"}
                onPress={() => setStepsOpen((open) => !open)}
              />
            </View>
          </View>
          {onReport && (
            <View accessibilityLabel="Quick updates to the room" className="flex-row gap-2">
              {QUICK_REPORTS.map(({ id, label, text }) => (
                <Pressable
                  key={id}
                  accessibilityRole="button"
                  accessibilityHint="Sends this to the room's chat"
                  accessibilityState={{ disabled: sending !== null, busy: sending === id }}
                  disabled={sending !== null}
                  onPress={() => {
                    setSending(id);
                    void onReport(text).finally(() => setSending(null));
                  }}
                  className={`min-h-12 flex-1 items-center justify-center rounded-2xl bg-secondary px-2 active:opacity-70 ${sending ? "opacity-60" : ""}`}
                >
                  <Text
                    maxFontSizeMultiplier={1.3}
                    className="text-center text-sm font-semibold text-secondary-foreground"
                  >
                    {label}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}
        </View>
      </View>
    </>
  );
}

function NextTurn({ trip }: { trip: Trip }) {
  const { progress, rerouting, error } = trip.navigation.view;
  const waiting = rerouting ? "Rerouting…" : progress ? null : (error ?? "Finding your location…");
  const TurnIcon = progress && MANEUVER_ICON[progress.step.maneuver];
  return (
    <View
      accessibilityLiveRegion="polite"
      className="min-h-24 flex-row items-center gap-4 rounded-3xl bg-nav px-4 py-3 shadow-md"
    >
      {waiting || !progress || !TurnIcon ? (
        <>
          {(rerouting || !error) && <ActivityIndicator color="white" />}
          <Text className="flex-1 text-lg font-semibold text-nav-foreground">{waiting}</Text>
        </>
      ) : (
        <>
          <TurnIcon size={52} color="white" strokeWidth={2.6} />
          <View className="flex-1">
            <Text maxFontSizeMultiplier={1.2} className="text-4xl font-black text-nav-foreground">
              {formatStepDistance(progress.distanceToStepM)}
            </Text>
            <Text maxFontSizeMultiplier={1.4} className="text-lg font-semibold text-nav-foreground" numberOfLines={3}>
              {progress.step.instruction}
            </Text>
          </View>
        </>
      )}
    </View>
  );
}

/** "Arjun is 1.2 km ahead", with the gap drawn underneath. */
function ConvoyStrip({ status, who }: { status: ConvoyStatus; who: Who }) {
  const other = status.otherId ? who(status.otherId) : null;
  const gap = `${convoyGapAt(status.gapM) * 100}%` as const;
  // The leader is always on the right.
  const following = status.role === "following";
  const me = <View className="size-4 rounded-full border-2 border-white bg-route" />;
  const them = other && <Avatar {...other} size={24} />;
  return (
    <View className="gap-1 rounded-2xl bg-card px-4 py-2 shadow-md">
      <Text className="text-sm font-semibold text-card-foreground">{convoyText(status, other?.name ?? null)}</Text>
      {other && (
        <View className="h-6 justify-center" importantForAccessibility="no-hide-descendants">
          <View className="h-1 rounded-full bg-muted" />
          <View className="absolute left-0 h-1 rounded-full bg-route" style={{ width: gap }} />
          <View className="absolute left-0">{following ? me : them}</View>
          <View className="absolute" style={{ left: gap }}>
            {following ? them : me}
          </View>
        </View>
      )}
    </View>
  );
}
