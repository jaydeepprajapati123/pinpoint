import type { LucideIcon } from "lucide-react-native";
import { Pressable, Text, useColorScheme, View } from "react-native";
import { THEME, type ThemeColor } from "@/lib/colors";

/** A decorative icon in one of the theme's colours; whatever it sits in carries the label. */
export function Icon({ as: Svg, size = 20, color = "foreground" }: { as: LucideIcon; size?: number; color?: ThemeColor }) {
  const theme = THEME[useColorScheme() === "dark" ? "dark" : "light"];
  return <Svg size={size} color={theme[color]} />;
}

export function IconButton({
  icon,
  label,
  onPress,
  color,
  disabled = false,
}: {
  icon: LucideIcon;
  label: string;
  onPress: () => void;
  color?: ThemeColor;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      className={`size-11 items-center justify-center rounded-full active:opacity-60 ${disabled ? "opacity-50" : ""}`}
    >
      <Icon as={icon} color={color} />
    </Pressable>
  );
}

/** A button floating over the map. Without `text` it's a round icon. */
export function MapButton({
  icon,
  label,
  text,
  badge = 0,
  onPress,
}: {
  icon: LucideIcon;
  label: string;
  text?: string;
  /** Unread count. */
  badge?: number;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      className={`h-11 flex-row items-center justify-center gap-2 rounded-full bg-card shadow-md active:opacity-70 ${text ? "px-4" : "w-11"}`}
    >
      <Icon as={icon} />
      {text && (
        <Text maxFontSizeMultiplier={1.3} className="text-sm font-semibold text-card-foreground">
          {text}
        </Text>
      )}
      {badge > 0 && (
        <View className="h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1">
          <Text allowFontScaling={false} className="text-[11px] font-bold text-primary-foreground">
            {badge > 99 ? "99+" : badge}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

/** One of a few choices, with an icon. */
export function IconChip({
  icon,
  label,
  selected,
  disabled = false,
  onPress,
}: {
  icon: LucideIcon;
  label: string;
  selected: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      className={`h-11 flex-row items-center gap-2 rounded-full px-4 active:opacity-70 ${selected ? "bg-primary" : "bg-secondary"} ${disabled ? "opacity-50" : ""}`}
    >
      <Icon as={icon} size={16} color={selected ? "primary-foreground" : "foreground"} />
      <Text className={`text-sm font-semibold ${selected ? "text-primary-foreground" : "text-secondary-foreground"}`}>
        {label}
      </Text>
    </Pressable>
  );
}
