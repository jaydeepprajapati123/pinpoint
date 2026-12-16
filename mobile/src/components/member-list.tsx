import { etaText } from "@pinpoint/core/eta";
import type { LatLng } from "@pinpoint/core/geo/distance";
import { formatAgo, freshness } from "@pinpoint/core/geo/freshness";
import type { MemberLocation } from "@pinpoint/core/locations";
import { initials, whereText } from "@pinpoint/core/members";
import type { Pin } from "@pinpoint/core/pins";
import type { BatteryInfo } from "@pinpoint/core/presence";
import type { MemberWithProfile } from "@pinpoint/core/rooms";
import UserMinus from "lucide-react-native/icons/user-minus";
import { Pressable, Text, View } from "react-native";
import { FALLBACK_COLOR } from "@/lib/colors";
import { BatteryLevel } from "./battery-level";
import { IconButton } from "./icon";

/** Everyone in the room. Tapping someone who shares shows them on the map. */
export function MemberList({
  members,
  userId,
  locations,
  online,
  approximate,
  headingTo,
  inSos,
  batteries,
  places,
  now,
  onFocus,
  onRemove,
}: {
  members: MemberWithProfile[];
  userId: string;
  locations: Record<string, MemberLocation>;
  online: ReadonlySet<string>;
  /** Members sharing a ~500 m area on purpose. */
  approximate: ReadonlySet<string>;
  /** Where people who share their arrival time are going. */
  headingTo: Record<string, { title: string; arriveAt: number }>;
  /** Members whose SOS is active. They can be shown on the map even if they aren't sharing. */
  inSos: ReadonlySet<string>;
  batteries: Record<string, BatteryInfo>;
  /** Pins you can see, to say "At Café" when someone is there. */
  places: Pin[];
  now: number;
  onFocus: (userId: string) => void;
  /** For the room owner: take this person out of the room. */
  onRemove: ((member: MemberWithProfile) => void) | undefined;
}) {
  const me = members.find((m) => m.user_id === userId);
  const myPosition: LatLng | null = me?.is_sharing ? (locations[userId] ?? null) : null;

  return (
    <View className="gap-2">
      <Text accessibilityRole="header" className="text-lg font-bold text-foreground">
        People · {members.length}
      </Text>
      {members.map((m) => {
        const name = m.profile?.display_name ?? "Unknown";
        const isMe = m.user_id === userId;
        const location = m.is_sharing ? locations[m.user_id] : undefined;
        const state = location ? freshness(location.updatedAt, now) : null;
        const isOnline = isMe || online.has(m.user_id);
        const sos = inSos.has(m.user_id);
        const battery = m.is_sharing ? batteries[m.user_id] : undefined;
        const heading = headingTo[m.user_id];
        const where = whereText({
          isMe,
          sharing: m.is_sharing,
          location,
          myPosition,
          places,
          approx: approximate.has(m.user_id),
        });
        return (
          <View
            key={m.user_id}
            className={`flex-row items-center rounded-2xl border-2 bg-muted ${sos ? "border-sos" : "border-transparent"}`}
          >
            <Pressable
              accessibilityRole={location || sos ? "button" : undefined}
              accessibilityHint={location || sos ? "Shows them on the map" : undefined}
              disabled={!location && !sos}
              onPress={() => onFocus(m.user_id)}
              className="min-h-14 flex-1 flex-row items-center gap-3 px-3 py-2 active:opacity-70"
            >
              <View>
                <View
                  className={`size-10 items-center justify-center rounded-full ${state === "stale" ? "opacity-60" : ""}`}
                  style={{ backgroundColor: m.profile?.avatar_color ?? FALLBACK_COLOR }}
                >
                  <Text className="text-sm font-bold text-white">{initials(name)}</Text>
                </View>
                <View
                  accessibilityLabel={isOnline ? "Has the room open" : "Doesn't have the room open"}
                  className={`absolute -bottom-0.5 -right-0.5 size-3.5 rounded-full border-2 border-muted ${isOnline ? "bg-live" : "bg-stale"}`}
                />
              </View>
              <View className="flex-1">
                <Text className="text-base font-semibold text-foreground" numberOfLines={1}>
                  {name}
                  {isMe && " (you)"}
                  {m.role === "owner" && " · owner"}
                </Text>
                {sos ? (
                  <Text className="text-sm font-bold text-sos" numberOfLines={1}>
                    Sent an SOS
                  </Text>
                ) : heading ? (
                  <Text className="text-sm font-medium text-primary" numberOfLines={1}>
                    Heading to {heading.title} · {etaText(heading.arriveAt, now)}
                  </Text>
                ) : (
                  <Text className="text-sm text-muted-foreground" numberOfLines={1}>
                    {where}
                  </Text>
                )}
              </View>
              {(location || battery) && (
                <View className="items-end">
                  {location && (
                    <Text
                      className={`text-sm ${state === "live" ? "font-semibold text-live" : "text-muted-foreground"}`}
                    >
                      {state === "live" ? "Live" : formatAgo(location.updatedAt, now)}
                    </Text>
                  )}
                  {battery && <BatteryLevel battery={battery} />}
                </View>
              )}
            </Pressable>
            {onRemove && !isMe && (
              <IconButton
                icon={UserMinus}
                label={`Remove ${name}`}
                color="muted-foreground"
                onPress={() => onRemove(m)}
              />
            )}
          </View>
        );
      })}
    </View>
  );
}
