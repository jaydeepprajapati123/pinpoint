import { formatAgo } from "@pinpoint/core/geo/freshness";
import { useState, useSyncExternalStore } from "react";
import { Switch, Text, View } from "react-native";
import { getShareStats, subscribeSharing, updateShare } from "@/lib/background-sharing";
import type { Share } from "@/lib/share-engine";
import type { ShareStats } from "@/lib/share-stats";
import { CROWD_SIZE } from "@/lib/use-fake-crowd";
import { Button, TextButton } from "./ui";

/** What the phone tests in PHASE0.md and PHASE2.md need. Remove once they've passed. */
export function TestTools({
  share,
  crowd,
  onCrowdChange,
  now,
}: {
  share: Share | null;
  crowd: boolean;
  onCrowdChange: (on: boolean) => void;
  now: number;
}) {
  const [open, setOpen] = useState(false);
  const stats = useSyncExternalStore(subscribeSharing, getShareStats);

  if (!open) return <TextButton onPress={() => setOpen(true)}>Show phone test tools</TextButton>;
  return (
    <View className="gap-3">
      {stats && <StatsPanel stats={stats} active={share !== null} now={now} />}
      {share && (
        <Button
          variant="secondary"
          onPress={() => void updateShare(share.roomId, { until: Date.now() + 2 * 60_000, label: "2 min" })}
        >
          Stop sharing in 2 min
        </Button>
      )}
      <ToggleRow label={`Map test: ${CROWD_SIZE} moving people`} value={crowd} onChange={onCrowdChange} />
      <TextButton onPress={() => setOpen(false)}>Hide phone test tools</TextButton>
    </View>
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
