import { View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";

/** You, while navigating: an arrow pointing `bearing` degrees clockwise from the top of the screen. */
export function NavPuck({ bearing = 0 }: { bearing?: number }) {
  return (
    <View
      accessible
      accessibilityLabel="You"
      className="size-14 items-center justify-center"
      style={{ transform: [{ rotate: `${bearing}deg` }] }}
    >
      <Svg width={48} height={48} viewBox="0 0 48 48">
        <Circle cx={24} cy={24} r={20} fill="white" stroke="rgb(148 163 184)" />
        <Path d="M24 9 L35 36 L24 30 L13 36 Z" fill="rgb(24 124 244)" />
      </Svg>
    </View>
  );
}
