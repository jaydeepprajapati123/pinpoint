import { Text, View } from "react-native";

/** A stop's number, the same on the map and in lists. */
export function StopNumber({ children }: { children: number }) {
  return (
    <View className="size-7 items-center justify-center rounded-full border-2 border-white bg-violet-600">
      <Text allowFontScaling={false} className="text-xs font-bold text-white">
        {children}
      </Text>
    </View>
  );
}
