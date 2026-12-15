import { friendlyError } from "@pinpoint/core/errors";
import type { LatLng } from "@pinpoint/core/geo/distance";
import {
  PIN_COLORS,
  PIN_ICON_LABELS,
  PIN_ICONS,
  PIN_MESSAGE_MAX,
  PIN_TITLE_MAX,
  pinFormSchema,
  type Pin,
  type PinFields,
} from "@pinpoint/core/pins";
import { firstError } from "@pinpoint/core/schemas";
import { useState, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { Chips } from "./chips";
import { Icon } from "./icon";
import { Panel } from "./panel";
import { PIN_ICON } from "./pin-icon";
import { Button, ErrorText, Field, Hint } from "./ui";

export type PinTarget = { at: LatLng } | { pin: Pin };

const DEFAULTS: PinFields = { title: "", message: "", icon: "pin", color: PIN_COLORS[0], visibility: "private" };
const COLOR_NAMES = ["Red", "Orange", "Yellow", "Green", "Teal", "Blue", "Purple", "Pink"];

const ONLY_ME = "Only me";
const EVERYONE = "Everyone in the room";

/** Create or edit a pin. */
export function PinForm({
  target,
  onSave,
  onClose,
}: {
  target: PinTarget;
  onSave: (fields: PinFields) => Promise<void>;
  onClose: () => void;
}) {
  const editing = "pin" in target;
  const [fields, setFields] = useState<PinFields>(() => {
    if (!editing) return DEFAULTS;
    const { title, message, icon, color, visibility } = target.pin;
    return { title, message, icon, color, visibility };
  });
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const set = (patch: Partial<PinFields>) => {
    setFields((f) => ({ ...f, ...patch }));
    setError(null);
  };

  const save = async () => {
    const parsed = pinFormSchema.safeParse(fields);
    if (!parsed.success) return setError(firstError(parsed));
    setPending(true);
    setError(null);
    try {
      await onSave(parsed.data);
      onClose();
    } catch (err) {
      setError(friendlyError(err));
      setPending(false);
    }
  };

  return (
    <Panel title={editing ? "Edit pin" : "Add a pin"} onClose={onClose}>
      <Field
        label="Title"
        placeholder="Meet here"
        value={fields.title}
        onChangeText={(title) => set({ title })}
        maxLength={PIN_TITLE_MAX}
        autoFocus={!editing}
      />
      <Field
        label="Message (optional)"
        placeholder="Parking is around the back. Lunch at 1."
        value={fields.message}
        onChangeText={(message) => set({ message })}
        maxLength={PIN_MESSAGE_MAX}
        multiline
      />
      <Choice label="Icon">
        {PIN_ICONS.map((icon) => (
          <Swatch
            key={icon}
            label={PIN_ICON_LABELS[icon]}
            selected={fields.icon === icon}
            onSelect={() => set({ icon })}
          >
            <Icon as={PIN_ICON[icon]} />
          </Swatch>
        ))}
      </Choice>
      <Choice label="Color">
        {PIN_COLORS.map((color, i) => (
          <Swatch
            key={color}
            label={COLOR_NAMES[i]}
            selected={fields.color === color}
            onSelect={() => set({ color })}
          >
            <View className="size-6 rounded-full" style={{ backgroundColor: color }} />
          </Swatch>
        ))}
      </Choice>
      <Chips
        label="Who can see it"
        options={[ONLY_ME, EVERYONE]}
        selected={fields.visibility === "room" ? EVERYONE : ONLY_ME}
        onSelect={(choice) => set({ visibility: choice === EVERYONE ? "room" : "private" })}
      />
      {editing && target.pin.visibility === "room" && fields.visibility === "private" && (
        <Hint>It disappears for everyone else.</Hint>
      )}
      <ErrorText>{error}</ErrorText>
      <Button onPress={() => void save()} pending={pending}>
        {editing ? "Save" : "Add pin"}
      </Button>
    </Panel>
  );
}

function Choice({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View className="gap-1.5">
      <Text className="text-sm text-muted-foreground">{label}</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel={label} className="flex-row flex-wrap gap-2">
        {children}
      </View>
    </View>
  );
}

function Swatch({
  label,
  selected,
  onSelect,
  children,
}: {
  label: string;
  selected: boolean;
  onSelect: () => void;
  children: ReactNode;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ checked: selected }}
      onPress={onSelect}
      className={`size-11 items-center justify-center rounded-2xl border-2 ${selected ? "border-foreground bg-muted" : "border-border"}`}
    >
      {children}
    </Pressable>
  );
}
