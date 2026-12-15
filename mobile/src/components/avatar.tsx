import { initials } from "@pinpoint/core/members";
import { Text, View } from "react-native";

export type Who = (userId: string) => { name: string; color: string };

/** Someone's initials in their colour. */
export function Avatar({ name, color, size = 28 }: { name: string; color: string; size?: number }) {
  return (
    <View
      className="items-center justify-center rounded-full border-2 border-white"
      style={{ width: size, height: size, backgroundColor: color }}
    >
      <Text allowFontScaling={false} className="font-bold text-white" style={{ fontSize: size * 0.36 }}>
        {initials(name)}
      </Text>
    </View>
  );
}

/** Several people side by side, overlapping. */
export function Avatars({ userIds, who, size }: { userIds: string[]; who: Who; size?: number }) {
  return (
    <View className="flex-row">
      {userIds.map((id, i) => (
        <View key={id} className={i > 0 ? "-ml-2" : ""}>
          <Avatar {...who(id)} size={size} />
        </View>
      ))}
    </View>
  );
}
