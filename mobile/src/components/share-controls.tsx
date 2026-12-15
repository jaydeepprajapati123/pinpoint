import { friendlyError } from "@pinpoint/core/errors";
import { LIVE_FOR_MS } from "@pinpoint/core/geo/freshness";
import { formatTimeLeft, SHARE_DURATIONS } from "@pinpoint/core/share-timer";
import { useState, useSyncExternalStore } from "react";
import { Linking, Switch, Text, View } from "react-native";
import {
  getShareStats,
  LocationBlockedError,
  startSharing,
  stopSharing,
  subscribeSharing,
  updateShare,
} from "@/lib/background-sharing";
import type { Share } from "@/lib/share-engine";
import { loadApproximate, saveApproximate } from "@/lib/share-preferences";
import { useLocationProblem, type LocationProblem } from "@/lib/use-location-problem";
import { Chips } from "./chips";
import { Button, ErrorText, Notice } from "./ui";

const KEEP_ON = "Keep on";
const UNTIL_ARRIVAL = "Until I arrive";
const EXACT = "Exact";
const APPROXIMATE = "Approximate (~500 m)";

const PROBLEMS: Record<LocationProblem, string> = {
  blocked: "Pinpoint isn't allowed to use your location, so the room can't see you move.",
  off: "Location is turned off on this phone, so the room can't see you move.",
  rough: "Your phone only gives Pinpoint a rough position. Allow precise location in settings to fix it.",
};

const endOf = (label: string) => {
  const duration = SHARE_DURATIONS.find((d) => d.label === label);
  return { label, until: duration ? Date.now() + duration.ms : null, untilArrival: label === UNTIL_ARRIVAL };
};

export function ShareControls({
  roomId,
  userId,
  share,
  sharingInRoom,
  now,
  refresh,
}: {
  roomId: string;
  userId: string;
  /** Sharing from this phone. */
  share: Share | null;
  /** Sharing according to the room, which may come from another device. */
  sharingInRoom: boolean;
  now: number;
  refresh: () => Promise<void>;
}) {
  const [savedApproximate, setSavedApproximate] = useState(() => loadApproximate(roomId));
  const [duration, setDuration] = useState(KEEP_ON);
  const [pending, setPending] = useState<boolean | null>(null);
  const [error, setError] = useState<{ message: string; blocked: boolean } | null>(null);
  const problem = useLocationProblem(share !== null);
  const stats = useSyncExternalStore(subscribeSharing, getShareStats);

  const approximate = share?.approximate ?? savedApproximate;
  const elsewhere = sharingInRoom && !share && pending === null;
  const silent = share && stats ? now - (stats.lastSentAt ?? stats.startedAt) > LIVE_FOR_MS : false;

  const toggle = async (on: boolean) => {
    setPending(on);
    setError(null);
    try {
      if (on) await startSharing({ roomId, approximate, ...endOf(duration) }, userId);
      else await stopSharing(roomId, userId);
      await refresh();
    } catch (err) {
      setError({ message: friendlyError(err), blocked: err instanceof LocationBlockedError });
    } finally {
      setPending(null);
    }
  };

  const changeDuration = (label: string) => {
    setDuration(label);
    if (share) void updateShare(roomId, endOf(label));
  };

  const changePrecision = (choice: string) => {
    const on = choice === APPROXIMATE;
    setSavedApproximate(on);
    saveApproximate(roomId, on);
    if (share) void updateShare(roomId, { approximate: on });
  };

  const summary = elsewhere
    ? "On from another device"
    : !share
      ? "The room can't see where you are"
      : share.until !== null
        ? `Visible · stops in ${formatTimeLeft(share.until, now)}`
        : share.untilArrival
          ? "Visible · stops when navigation says you've arrived"
          : "Visible until you turn it off, even with your phone locked";

  return (
    <View className="gap-3">
      <View className={`min-h-16 flex-row items-center gap-3 rounded-2xl px-4 py-2 ${share ? "bg-accent" : "bg-muted"}`}>
        <View className="flex-1">
          <Text className={`text-base font-semibold ${share ? "text-accent-foreground" : "text-foreground"}`}>
            Share my location
          </Text>
          <Text className={`text-sm ${share ? "text-accent-foreground" : "text-muted-foreground"}`}>{summary}</Text>
        </View>
        <Switch
          accessibilityLabel="Share my location"
          value={pending ?? (share !== null || elsewhere)}
          disabled={pending !== null}
          onValueChange={(on) => void toggle(on)}
        />
      </View>

      <ErrorText>{error?.message ?? null}</ErrorText>
      {problem && <Notice>{PROBLEMS[problem]}</Notice>}
      {!problem && silent && (
        <Notice>The room hasn&apos;t had your position for a while. Pinpoint keeps trying.</Notice>
      )}
      {(error?.blocked || problem === "blocked" || problem === "rough") && (
        <Button variant="secondary" onPress={() => void Linking.openSettings()}>
          Open settings
        </Button>
      )}
      {elsewhere && (
        <Button variant="secondary" onPress={() => void toggle(true)}>
          Share from this phone
        </Button>
      )}

      <Chips
        label="Stop sharing after"
        options={[KEEP_ON, ...SHARE_DURATIONS.map((d) => d.label), UNTIL_ARRIVAL]}
        selected={share ? (share.label ?? KEEP_ON) : duration}
        onSelect={changeDuration}
      />
      <Chips
        label="What the room sees"
        options={[EXACT, APPROXIMATE]}
        selected={approximate ? APPROXIMATE : EXACT}
        onSelect={changePrecision}
      />
    </View>
  );
}
