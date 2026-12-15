import type { Pin, PinIcon as PinIconKey } from "@pinpoint/core/pins";
import type { LucideIcon } from "lucide-react-native";
import BedDouble from "lucide-react-native/icons/bed-double";
import Camera from "lucide-react-native/icons/camera";
import Coffee from "lucide-react-native/icons/coffee";
import Flag from "lucide-react-native/icons/flag";
import Fuel from "lucide-react-native/icons/fuel";
import House from "lucide-react-native/icons/house";
import MapPin from "lucide-react-native/icons/map-pin";
import SquareParking from "lucide-react-native/icons/square-parking";
import Star from "lucide-react-native/icons/star";
import TriangleAlert from "lucide-react-native/icons/triangle-alert";
import Utensils from "lucide-react-native/icons/utensils";
import { View } from "react-native";

/** The same icons as the website. */
export const PIN_ICON: Record<PinIconKey, LucideIcon> = {
  pin: MapPin,
  flag: Flag,
  star: Star,
  food: Utensils,
  coffee: Coffee,
  hotel: BedDouble,
  fuel: Fuel,
  parking: SquareParking,
  camera: Camera,
  home: House,
  alert: TriangleAlert,
};

/** The pin's icon in a circle of its colour. */
export function PinBadge({ pin, size = 40 }: { pin: Pick<Pin, "icon" | "color">; size?: number }) {
  const Icon = PIN_ICON[pin.icon];
  return (
    <View
      className="items-center justify-center rounded-full"
      style={{ width: size, height: size, backgroundColor: pin.color }}
    >
      <Icon size={Math.round(size * 0.5)} color="white" />
    </View>
  );
}
