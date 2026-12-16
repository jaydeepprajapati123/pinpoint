import * as Battery from "expo-battery";
import { useMemo } from "react";
import { roundBattery, type BatteryInfo } from "@pinpoint/core/presence";

const toInfo = ({ batteryLevel, batteryState }: Battery.PowerState): BatteryInfo | null =>
  // -1 when the phone doesn't say.
  batteryLevel < 0
    ? null
    : {
        level: roundBattery(batteryLevel),
        charging: batteryState === Battery.BatteryState.CHARGING || batteryState === Battery.BatteryState.FULL,
      };

/** Works without a screen open too. */
export const readBattery = () => Battery.getPowerStateAsync().then(toInfo, () => null);

/** This phone's battery while `enabled`. */
export function useBattery(enabled: boolean): BatteryInfo | null {
  const info = toInfo(Battery.usePowerState());
  const level = info?.level;
  const charging = info?.charging ?? false;
  return useMemo(
    () => (enabled && level !== undefined ? { level, charging } : null),
    [enabled, level, charging],
  );
}
