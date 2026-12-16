import { formatDistance } from "@pinpoint/core/directions";
import { distanceMeters, type LatLng } from "@pinpoint/core/geo/distance";
import { formatAgo } from "@pinpoint/core/geo/freshness";
import type { SosAlert } from "@pinpoint/core/presence";
import type { ActiveSos } from "@pinpoint/core/use-sos";
import Siren from "lucide-react-native/icons/siren";
import { useState, type ReactNode } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { confirm } from "@/lib/confirm";

/** Asks first, then sends an SOS with your exact position to the room. */
export function SosButton({
  onSend,
  stays,
}: {
  onSend: () => Promise<void>;
  /** It's stored, so it outlives the app and reaches locked phones. */
  stays: boolean;
}) {
  const [sending, setSending] = useState(false);
  const ask = () =>
    confirm(
      "Send an SOS?",
      `Everyone in the room${stays ? "" : " with it open"} gets an alert and sees your exact location, even if you aren't sharing your location. It stays until you say you're safe${stays ? "" : " or leave the room screen"}.\n\nThis doesn't call emergency services.`,
      "Send SOS",
      () => {
        setSending(true);
        void onSend().finally(() => setSending(false));
      },
    );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Send an SOS to the room"
      accessibilityState={{ disabled: sending, busy: sending }}
      disabled={sending}
      onPress={ask}
      className="h-11 flex-row items-center justify-center gap-2 self-start rounded-full bg-sos px-4 shadow-md active:opacity-70"
    >
      {sending ? <ActivityIndicator size="small" color="white" /> : <Siren size={18} color="white" />}
      <Text maxFontSizeMultiplier={1.3} className="text-sm font-bold text-white">
        SOS
      </Text>
    </Pressable>
  );
}

/** Your own SOS while it's active, and everyone else's. */
export function SosBanners({
  mine,
  delivered,
  others,
  myPosition,
  now,
  onSafe,
  onShow,
}: {
  mine: SosAlert | null;
  /** False while the room may not have yours yet. */
  delivered: boolean;
  others: ActiveSos[];
  /** To say how far away they are. */
  myPosition: LatLng | null;
  now: number;
  onSafe: () => void;
  onShow: (userId: string) => void;
}) {
  const since = (sos: SosAlert) => formatAgo(sos.startedAt ?? sos.at, now);
  return (
    <>
      {mine && (
        <Banner
          title={delivered ? `SOS sent ${since(mine)}` : "Sending your SOS…"}
          detail={delivered ? "The room can see where you are." : "Not everyone may have it yet. Keep Pinpoint open."}
          action="I'm safe"
          onPress={() =>
            confirm("Are you safe?", "The SOS ends and the room is told you're safe.", "I'm safe", onSafe)
          }
        />
      )}
      {others.map(({ userId, name, sos }) => (
        <Banner
          key={userId}
          title={`${name} sent an SOS`}
          detail={
            <>
              {since(sos)}
              {myPosition && ` · ${formatDistance(distanceMeters(myPosition, sos))} from you`}
            </>
          }
          action="Show"
          onPress={() => onShow(userId)}
        />
      ))}
    </>
  );
}

function Banner({
  title,
  detail,
  action,
  onPress,
}: {
  title: string;
  detail: ReactNode;
  action: string;
  onPress: () => void;
}) {
  return (
    <View className="flex-row items-center gap-3 rounded-2xl bg-red-600 py-2 pl-4 pr-2 shadow-md">
      <Siren size={20} color="white" />
      <View className="flex-1" accessible accessibilityRole="alert" accessibilityLiveRegion="assertive">
        <Text className="text-base font-bold text-white" numberOfLines={2}>
          {title}
        </Text>
        <Text className="text-sm text-white">{detail}</Text>
      </View>
      <Pressable
        accessibilityRole="button"
        onPress={onPress}
        className="h-11 justify-center rounded-full bg-white px-4 active:opacity-80"
      >
        <Text maxFontSizeMultiplier={1.3} className="text-sm font-bold text-red-700">
          {action}
        </Text>
      </Pressable>
    </View>
  );
}
