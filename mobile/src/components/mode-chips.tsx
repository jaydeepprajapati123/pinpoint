import { TRAVEL_MODES, type TravelMode } from "@pinpoint/core/routing/types";
import type { LucideIcon } from "lucide-react-native";
import Bike from "lucide-react-native/icons/bike";
import Car from "lucide-react-native/icons/car";
import Footprints from "lucide-react-native/icons/footprints";
import { View } from "react-native";
import { IconChip } from "./icon";

const MODES: Record<TravelMode, { label: string; icon: LucideIcon }> = {
  car: { label: "Car", icon: Car },
  walk: { label: "Walk", icon: Footprints },
  bike: { label: "Bike", icon: Bike },
};

export function ModeChips({ mode, onChange }: { mode: TravelMode; onChange: (mode: TravelMode) => void }) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Travel mode" className="flex-row flex-wrap gap-2">
      {TRAVEL_MODES.map((m) => (
        <IconChip key={m} {...MODES[m]} selected={m === mode} onPress={() => onChange(m)} />
      ))}
    </View>
  );
}
