import { formatDistance } from "@pinpoint/core/directions";
import { STOP_CATEGORIES, STOP_CATEGORY_META, type StopCategory } from "@pinpoint/core/stops/categories";
import { formatDetour, stopTargetOptions } from "@pinpoint/core/stops/client";
import type { StopSuggestion } from "@pinpoint/core/stops/types";
import type { useStopFinder } from "@pinpoint/core/use-stop-finder";
import type { LucideIcon } from "lucide-react-native";
import Banknote from "lucide-react-native/icons/banknote";
import BedDouble from "lucide-react-native/icons/bed-double";
import Coffee from "lucide-react-native/icons/coffee";
import Fuel from "lucide-react-native/icons/fuel";
import Pill from "lucide-react-native/icons/pill";
import PlugZap from "lucide-react-native/icons/plug-zap";
import Toilet from "lucide-react-native/icons/toilet";
import Utensils from "lucide-react-native/icons/utensils";
import X from "lucide-react-native/icons/x";
import { useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { Chips } from "./chips";
import { IconButton, IconChip } from "./icon";
import { StopNumber } from "./stop-number";
import { Button, ErrorText, Hint, TextButton } from "./ui";

const ICON: Record<StopCategory, LucideIcon> = {
  food: Utensils,
  coffee: Coffee,
  fuel: Fuel,
  ev: PlugZap,
  hotel: BedDouble,
  restroom: Toilet,
  atm: Banknote,
  pharmacy: Pill,
};

/** Search for places with a small detour along the route. */
export function StopFinder({
  finder,
  durationS,
  canAdd,
  addingId,
  onShow,
  onAdd,
}: {
  finder: ReturnType<typeof useStopFinder>;
  durationS: number;
  /** False once the route has the maximum number of stops. */
  canAdd: boolean;
  addingId: string | null;
  onShow: (stop: StopSuggestion) => void;
  onAdd: (stop: StopSuggestion, category: StopCategory) => void;
}) {
  const { state } = finder;
  const [open, setOpen] = useState(false);
  const spots = stopTargetOptions(durationS);

  if (!open) {
    return (
      <Button variant="secondary" disabled={!canAdd} onPress={() => setOpen(true)}>
        {canAdd ? "Find a stop on the way" : "Stop limit reached"}
      </Button>
    );
  }

  return (
    <View className="gap-3">
      <View className="flex-row items-center justify-between">
        <Text accessibilityRole="header" className="text-base font-semibold text-foreground">
          Find a stop on the way
        </Text>
        <TextButton
          onPress={() => {
            finder.clear();
            setOpen(false);
          }}
        >
          Done
        </TextButton>
      </View>
      <View accessibilityRole="radiogroup" accessibilityLabel="Kind of stop" className="flex-row flex-wrap gap-2">
        {STOP_CATEGORIES.map((c) => (
          <IconChip
            key={c}
            icon={ICON[c]}
            label={STOP_CATEGORY_META[c].label}
            selected={state.status !== "idle" && state.category === c}
            onPress={() => finder.pickCategory(c)}
          />
        ))}
      </View>
      {spots.length > 1 && (
        <Chips
          label="Around"
          options={spots.map((s) => s.label)}
          selected={spots.find((s) => s.value === finder.at)?.label ?? ""}
          onSelect={(label) => {
            const spot = spots.find((s) => s.label === label);
            if (spot) finder.setAt(spot.value);
          }}
        />
      )}

      {state.status === "idle" && <Hint>Pick what you need and Pinpoint finds the places with the smallest detour.</Hint>}
      {state.status === "loading" && (
        <View accessibilityLiveRegion="polite" className="flex-row items-center gap-2">
          <ActivityIndicator size="small" />
          <Hint>Searching OpenStreetMap… this can take up to 20 seconds.</Hint>
        </View>
      )}
      {state.status === "error" && (
        <View className="gap-3">
          <ErrorText>{state.message}</ErrorText>
          <Button variant="secondary" onPress={finder.retry}>
            Try again
          </Button>
        </View>
      )}
      {state.status === "ready" && state.result.suggestions.length === 0 && (
        <Hint>
          No {STOP_CATEGORY_META[state.category].label.toLowerCase()} found near that part of the route. Try another spot
          or category.
        </Hint>
      )}
      {state.status === "ready" &&
        state.result.suggestions.map((s, i) => (
          <View key={s.id} className="flex-row items-center rounded-2xl bg-muted pr-3">
            <Pressable
              accessibilityRole="button"
              accessibilityHint="Shows it on the map"
              onPress={() => onShow(s)}
              className="min-h-14 flex-1 flex-row items-center gap-3 px-3 py-2 active:opacity-70"
            >
              <StopNumber>{i + 1}</StopNumber>
              <View className="flex-1">
                <Text className="text-base font-semibold text-foreground" numberOfLines={2}>
                  {s.name}
                </Text>
                <Text className="text-sm text-muted-foreground">
                  {formatDetour(s.detourS)} · {formatDistance(s.distanceFromTargetM)} from that spot
                  {s.detail && ` · ${s.detail}`}
                </Text>
                {s.openingHours && (
                  <Text className="text-sm text-muted-foreground" numberOfLines={1}>
                    Hours: {s.openingHours}
                  </Text>
                )}
              </View>
            </Pressable>
            {addingId === s.id ? (
              <ActivityIndicator accessibilityLabel={`Adding ${s.name}`} size="small" />
            ) : (
              canAdd &&
              addingId === null && <TextButton onPress={() => onAdd(s, state.category)}>Add</TextButton>
            )}
          </View>
        ))}
      {state.status === "ready" && state.result.suggestions.length > 0 && (
        <Hint>
          Places © OpenStreetMap contributors. The detour is the extra time compared with the route without the stop.
        </Hint>
      )}
    </View>
  );
}

/** A suggested stop picked on the map. */
export function StopCard({
  stop,
  adding,
  disabled,
  onAdd,
  onClose,
}: {
  stop: StopSuggestion;
  adding: boolean;
  disabled: boolean;
  onAdd: () => void;
  onClose: () => void;
}) {
  const about = [stop.detail, stop.address].filter(Boolean).join(" · ");
  return (
    <View className="gap-2 rounded-2xl bg-card py-2 pl-4 pr-2 shadow-md">
      <View className="flex-row items-center gap-3">
        <View className="flex-1">
          <Text className="text-base font-semibold text-card-foreground" numberOfLines={2}>
            {stop.name}
          </Text>
          <Text className="text-sm text-muted-foreground" numberOfLines={2}>
            {formatDetour(stop.detourS)}
            {about !== "" && ` · ${about}`}
          </Text>
          {stop.openingHours && (
            <Text className="text-sm text-muted-foreground" numberOfLines={2}>
              Hours: {stop.openingHours}
            </Text>
          )}
        </View>
        <IconButton icon={X} label="Close suggested stop" onPress={onClose} />
      </View>
      <Button className="mr-2" pending={adding} disabled={disabled} onPress={onAdd}>
        Add stop
      </Button>
    </View>
  );
}
