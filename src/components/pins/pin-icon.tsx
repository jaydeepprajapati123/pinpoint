import {
  BedDouble,
  Camera,
  Coffee,
  Flag,
  Fuel,
  House,
  MapPin,
  SquareParking,
  Star,
  TriangleAlert,
  Utensils,
  type LucideIcon,
} from "lucide-react";
import type { PinIcon as PinIconKey } from "@pinpoint/core/pins";

const ICONS: Record<PinIconKey, LucideIcon> = {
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

export function PinIcon({ icon, className }: { icon: PinIconKey; className?: string }) {
  const Icon = ICONS[icon] ?? MapPin;
  return <Icon className={className} aria-hidden />;
}
