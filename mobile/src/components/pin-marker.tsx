import type { Pin } from "@pinpoint/core/pins";
import Lock from "lucide-react-native/icons/lock";
import MapPin from "lucide-react-native/icons/map-pin";
import { Text, View } from "react-native";
import { PIN_ICON } from "./pin-icon";

/** Android cuts off anything outside a marker's own box, so the tip and the lock need to fit in it. */
const WIDTH = 56;
const HEIGHT = 54;

/** A teardrop whose tip is at the bottom centre: anchor it there. */
export function PinMarker({ pin, selected }: { pin: Pin; selected: boolean }) {
  const Icon = PIN_ICON[pin.icon];
  const isPrivate = pin.visibility === "private";
  const size = selected ? 38 : 32;
  // The square stands on its corner, so its tip is half a diagonal below its centre.
  const top = HEIGHT - size / Math.SQRT2 - size / 2;
  return (
    <View style={{ width: WIDTH, height: HEIGHT }}>
      <View
        className={`absolute items-center justify-center border-2 border-white ${isPrivate ? "border-dashed" : ""}`}
        style={{
          width: size,
          height: size,
          left: (WIDTH - size) / 2,
          top,
          borderRadius: size / 2,
          borderBottomRightRadius: 0,
          backgroundColor: pin.color,
          transform: [{ rotate: "45deg" }],
        }}
      >
        <View style={{ transform: [{ rotate: "-45deg" }] }}>
          <Icon size={size / 2} color="white" />
        </View>
      </View>
      {isPrivate && (
        <View
          className="absolute size-4 items-center justify-center rounded-full bg-black"
          style={{ left: (WIDTH + size) / 2 - 10, top: top - 3 }}
        >
          <Lock size={9} color="white" />
        </View>
      )}
    </View>
  );
}

/** Several pins too close together to tell apart at this zoom. */
export function PinGroupMarker({ count }: { count: number }) {
  return (
    <View className="h-9 flex-row items-center gap-1 rounded-full border-2 border-white bg-foreground px-2.5">
      <MapPin size={14} color="rgb(161 165 171)" />
      <Text allowFontScaling={false} className="text-sm font-bold text-background">
        {count}
      </Text>
    </View>
  );
}
