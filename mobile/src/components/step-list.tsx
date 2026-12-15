import { formatDistance } from "@pinpoint/core/directions";
import type { RouteStep } from "@pinpoint/core/routing/types";
import { Text, View } from "react-native";
import { Icon } from "./icon";
import { MANEUVER_ICON } from "./maneuver-icon";

/** Every turn, or only those from `from` on; that one is highlighted. */
export function StepList({ steps, from }: { steps: RouteStep[]; from?: number }) {
  return (
    <View accessibilityLabel="Steps">
      {steps.slice(from ?? 0).map((step, i) => (
        <View key={i} className={`flex-row gap-3 rounded-xl px-2 py-2.5 ${from !== undefined && i === 0 ? "bg-accent" : ""}`}>
          <Icon as={MANEUVER_ICON[step.maneuver]} size={18} color="muted-foreground" />
          <Text className="flex-1 text-sm text-foreground">{step.instruction}</Text>
          {step.distanceM > 0 && <Text className="text-sm text-muted-foreground">{formatDistance(step.distanceM)}</Text>}
        </View>
      ))}
    </View>
  );
}
