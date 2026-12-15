import type { Maneuver } from "@pinpoint/core/routing/types";
import type { LucideIcon } from "lucide-react-native";
import ArrowUp from "lucide-react-native/icons/arrow-up";
import CornerUpLeft from "lucide-react-native/icons/corner-up-left";
import CornerUpRight from "lucide-react-native/icons/corner-up-right";
import Flag from "lucide-react-native/icons/flag";
import MoveUpLeft from "lucide-react-native/icons/move-up-left";
import MoveUpRight from "lucide-react-native/icons/move-up-right";
import Navigation from "lucide-react-native/icons/navigation";
import RotateCcw from "lucide-react-native/icons/rotate-ccw";
import Undo2 from "lucide-react-native/icons/undo-2";

export const MANEUVER_ICON: Record<Maneuver, LucideIcon> = {
  depart: Navigation,
  arrive: Flag,
  straight: ArrowUp,
  left: CornerUpLeft,
  right: CornerUpRight,
  "slight-left": MoveUpLeft,
  "slight-right": MoveUpRight,
  "sharp-left": CornerUpLeft,
  "sharp-right": CornerUpRight,
  uturn: Undo2,
  roundabout: RotateCcw,
};
