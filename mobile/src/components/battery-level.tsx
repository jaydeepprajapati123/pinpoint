import { isLowBattery, type BatteryInfo } from "@pinpoint/core/presence";
import BatteryCharging from "lucide-react-native/icons/battery-charging";
import BatteryFull from "lucide-react-native/icons/battery-full";
import BatteryLow from "lucide-react-native/icons/battery-low";
import BatteryMedium from "lucide-react-native/icons/battery-medium";
import { Text, View } from "react-native";
import { Icon } from "./icon";

export const batteryPercent = ({ level }: BatteryInfo) => `${Math.round(level * 100)}%`;

export function BatteryLevel({ battery }: { battery: BatteryInfo }) {
  const low = isLowBattery(battery);
  const icon = battery.charging
    ? BatteryCharging
    : low
      ? BatteryLow
      : battery.level <= 0.6
        ? BatteryMedium
        : BatteryFull;
  const percent = batteryPercent(battery);
  return (
    <View
      accessible
      accessibilityLabel={`Battery ${percent}${battery.charging ? ", charging" : ""}`}
      className="flex-row items-center gap-0.5"
    >
      <Icon as={icon} size={16} color={low ? "destructive" : "muted-foreground"} />
      <Text
        maxFontSizeMultiplier={1.3}
        className={`text-xs ${low ? "font-semibold text-destructive" : "text-muted-foreground"}`}
      >
        {percent}
      </Text>
    </View>
  );
}
