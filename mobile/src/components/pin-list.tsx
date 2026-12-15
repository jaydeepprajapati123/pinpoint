import type { Pin } from "@pinpoint/core/pins";
import { Pressable, Text, View } from "react-native";
import { PinBadge } from "./pin-icon";
import { Hint } from "./ui";

export function PinList({
  pins,
  userId,
  nameOf,
  onFocus,
}: {
  pins: Pin[];
  userId: string;
  nameOf: (userId: string) => string;
  onFocus: (pinId: string) => void;
}) {
  return (
    <View className="gap-2">
      <Text accessibilityRole="header" className="text-lg font-bold text-foreground">
        Pins · {pins.length}
      </Text>
      {pins.length === 0 && <Hint>Hold your finger on the map, or tap Pin, to mark a place.</Hint>}
      {pins.map((pin) => (
        <Pressable
          key={pin.id}
          accessibilityRole="button"
          accessibilityHint="Shows it on the map"
          onPress={() => onFocus(pin.id)}
          className="min-h-14 flex-row items-center gap-3 rounded-2xl bg-muted px-3 py-2 active:opacity-70"
        >
          <PinBadge pin={pin} />
          <View className="flex-1">
            <Text className="text-base font-semibold text-foreground" numberOfLines={1}>
              {pin.title}
            </Text>
            <Text className="text-sm text-muted-foreground" numberOfLines={1}>
              {pin.owner_id === userId ? "You" : nameOf(pin.owner_id)}
              {pin.visibility === "private" && " · only you"}
              {pin.message !== "" && ` · ${pin.message}`}
            </Text>
          </View>
        </Pressable>
      ))}
    </View>
  );
}
