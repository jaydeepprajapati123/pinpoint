import { Pressable, Text, View } from "react-native";

/** Pick one of a few short options. */
export function Chips<T extends string>({
  label,
  options,
  selected,
  onSelect,
}: {
  label: string;
  options: readonly T[];
  selected: T;
  onSelect: (option: T) => void;
}) {
  return (
    <View className="gap-1.5">
      <Text className="text-sm text-muted-foreground">{label}</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel={label} className="flex-row flex-wrap gap-2">
        {options.map((option) => {
          const on = option === selected;
          return (
            <Pressable
              key={option}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              onPress={() => onSelect(option)}
              className={`min-h-11 items-center justify-center rounded-full px-4 ${on ? "bg-primary" : "bg-secondary"}`}
            >
              <Text
                className={`text-sm font-semibold ${on ? "text-primary-foreground" : "text-secondary-foreground"}`}
              >
                {option}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
