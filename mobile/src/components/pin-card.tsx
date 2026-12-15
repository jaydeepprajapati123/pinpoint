import { etaText } from "@pinpoint/core/eta";
import { formatAgo } from "@pinpoint/core/geo/freshness";
import type { Pin } from "@pinpoint/core/pins";
import { REACTIONS, type ReactionEmoji, type ReactionSummary } from "@pinpoint/core/reactions";
import { toDeviceTime } from "@pinpoint/core/server-clock";
import Navigation from "lucide-react-native/icons/navigation";
import X from "lucide-react-native/icons/x";
import { Pressable, ScrollView, Text, View } from "react-native";
import { IconButton } from "./icon";
import { PinBadge } from "./pin-icon";
import { TextButton } from "./ui";

/** A selected pin: what it says, reactions, and what you may do with it. */
export function PinCard({
  pin,
  authorName,
  isMine,
  canDelete,
  onTheWay,
  reactions,
  now,
  onReact,
  onDirections,
  onEdit,
  onDelete,
  onClose,
}: {
  pin: Pin;
  authorName: string;
  isMine: boolean;
  canDelete: boolean;
  /** Others navigating here. */
  onTheWay: { userId: string; name: string; color: string; arriveAt: number }[];
  /** Undefined when reactions aren't set up in the database. */
  reactions: ReactionSummary[] | undefined;
  now: number;
  onReact: (emoji: ReactionEmoji, on: boolean) => void;
  onDirections: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const reacted = reactions?.map((r) => `${r.emoji} ${r.names.join(", ")}`).join("   ");
  return (
    <View className="gap-2 rounded-2xl bg-card py-2 pl-4 pr-2 shadow-md">
      <View className="flex-row items-center gap-3">
        <PinBadge pin={pin} size={32} />
        <View className="flex-1">
          <Text className="text-base font-semibold text-card-foreground" numberOfLines={2}>
            {pin.title}
          </Text>
          <Text className="text-sm text-muted-foreground" numberOfLines={1}>
            {isMine ? "You" : authorName} · {formatAgo(toDeviceTime(Date.parse(pin.created_at)), now)}
            {pin.visibility === "private" && " · only you can see it"}
          </Text>
        </View>
        <IconButton icon={X} label="Close pin" onPress={onClose} />
      </View>
      {pin.message !== "" && (
        <ScrollView style={{ maxHeight: 84 }} className="pr-2">
          <Text selectable className="text-sm text-card-foreground">
            {pin.message}
          </Text>
        </ScrollView>
      )}
      {onTheWay.length > 0 && (
        <View accessibilityLabel="On the way here" className="gap-1 pr-2">
          {onTheWay.map((p) => (
            <View key={p.userId} className="flex-row items-center gap-2">
              <Navigation size={14} color={p.color} />
              <Text className="flex-1 text-sm font-medium text-card-foreground" numberOfLines={1}>
                {p.name}
              </Text>
              <Text className="text-sm text-muted-foreground">{etaText(p.arriveAt, now)}</Text>
            </View>
          ))}
        </View>
      )}
      {reactions && (
        <View className="flex-row flex-wrap gap-1">
          {REACTIONS.map((emoji) => {
            const r = reactions.find((x) => x.emoji === emoji);
            return (
              <Pressable
                key={emoji}
                accessibilityRole="togglebutton"
                accessibilityLabel={`${emoji}, ${r?.count ?? 0}`}
                accessibilityState={{ checked: r?.mine ?? false }}
                onPress={() => onReact(emoji, !r?.mine)}
                className={`h-11 min-w-11 flex-row items-center justify-center gap-1 rounded-full border px-2 active:opacity-60 ${r?.mine ? "border-primary bg-accent" : "border-border"}`}
              >
                <Text maxFontSizeMultiplier={1.3} className="text-base">
                  {emoji}
                </Text>
                {r && (
                  <Text maxFontSizeMultiplier={1.3} className="text-sm font-semibold text-card-foreground">
                    {r.count}
                  </Text>
                )}
              </Pressable>
            );
          })}
        </View>
      )}
      {reacted ? (
        <Text className="text-xs text-muted-foreground" numberOfLines={2}>
          {reacted}
        </Text>
      ) : null}
      <View className="flex-row gap-6">
        <TextButton onPress={onDirections}>Directions</TextButton>
        {isMine && <TextButton onPress={onEdit}>Edit</TextButton>}
        {canDelete && (
          <TextButton danger onPress={onDelete}>
            {isMine ? "Delete" : "Remove"}
          </TextButton>
        )}
      </View>
    </View>
  );
}
