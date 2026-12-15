import { friendlyError } from "@pinpoint/core/errors";
import type { Pin } from "@pinpoint/core/pins";
import { createPoll, POLL_MAX_OPTIONS, POLL_MIN_OPTIONS, POLL_QUESTION_MAX } from "@pinpoint/core/polls";
import Check from "lucide-react-native/icons/check";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Icon } from "./icon";
import { Panel } from "./panel";
import { PinBadge } from "./pin-icon";
import { Button, ErrorText, Field, Hint } from "./ui";

const PICKED_AT_START = 3;

export function PollForm({
  roomId,
  pins,
  onCreated,
  onClose,
}: {
  roomId: string;
  /** Pins shared with the room. */
  pins: Pin[];
  onCreated: () => void;
  onClose: () => void;
}) {
  const [question, setQuestion] = useState("Where shall we go?");
  const [picked, setPicked] = useState(() => pins.slice(0, PICKED_AT_START).map((p) => p.id));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A pin can be deleted while you're choosing.
  const chosen = picked.filter((id) => pins.some((p) => p.id === id));
  const full = chosen.length >= POLL_MAX_OPTIONS;

  const start = async () => {
    setPending(true);
    setError(null);
    try {
      await createPoll(roomId, question, chosen);
      onCreated();
      onClose();
    } catch (err) {
      setError(friendlyError(err));
      setPending(false);
    }
  };

  return (
    <Panel title="New poll" onClose={onClose}>
      <Field label="Question" value={question} onChangeText={setQuestion} maxLength={POLL_QUESTION_MAX} />
      <View className="gap-2">
        <Hint>
          Pick {POLL_MIN_OPTIONS} to {POLL_MAX_OPTIONS} shared pins ({chosen.length} picked). Everyone gets one vote and
          can change it until the poll is closed.
        </Hint>
        {pins.map((pin) => {
          const on = chosen.includes(pin.id);
          return (
            <Pressable
              key={pin.id}
              accessibilityRole="checkbox"
              accessibilityLabel={pin.title}
              accessibilityState={{ checked: on, disabled: !on && full }}
              disabled={!on && full}
              onPress={() => setPicked(on ? chosen.filter((id) => id !== pin.id) : [...chosen, pin.id])}
              className={`min-h-12 flex-row items-center gap-3 rounded-2xl border-2 px-3 active:opacity-70 ${on ? "border-primary bg-accent" : "border-border"} ${!on && full ? "opacity-50" : ""}`}
            >
              <PinBadge pin={pin} size={28} />
              <Text className="flex-1 text-base text-foreground" numberOfLines={1}>
                {pin.title}
              </Text>
              {on && <Icon as={Check} color="primary" />}
            </Pressable>
          );
        })}
      </View>
      <ErrorText>{error}</ErrorText>
      <Button
        onPress={() => void start()}
        pending={pending}
        disabled={question.trim() === "" || chosen.length < POLL_MIN_OPTIONS}
      >
        Start poll
      </Button>
    </Panel>
  );
}
