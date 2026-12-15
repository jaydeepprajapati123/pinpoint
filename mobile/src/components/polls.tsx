import { friendlyError } from "@pinpoint/core/errors";
import type { Pin } from "@pinpoint/core/pins";
import {
  deletePoll,
  POLL_MIN_OPTIONS,
  setPollClosed,
  tallyPoll,
  vote,
  withdrawVote,
  type Poll,
} from "@pinpoint/core/polls";
import Check from "lucide-react-native/icons/check";
import MapPin from "lucide-react-native/icons/map-pin";
import Trophy from "lucide-react-native/icons/trophy";
import { useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { confirm } from "@/lib/confirm";
import { Icon, IconButton } from "./icon";
import { PinBadge } from "./pin-icon";
import { ErrorText, Hint, TextButton } from "./ui";

const CLOSED_SHOWN = 3;

/** Polls over shared pins: "Where shall we eat?" */
export function Polls({
  polls,
  pins,
  userId,
  isOwner,
  nameOf,
  onChanged,
  onNew,
  onFocusPin,
}: {
  polls: Poll[];
  /** Pins you can see; only shared ones can be options. */
  pins: Pin[];
  userId: string;
  isOwner: boolean;
  nameOf: (userId: string) => string;
  /** Your own change went through: reload now rather than waiting for the broadcast. */
  onChanged: () => void;
  onNew: () => void;
  onFocusPin: (pinId: string) => void;
}) {
  const canStart = pins.filter((p) => p.visibility === "room").length >= POLL_MIN_OPTIONS;
  const open = polls.filter((p) => !p.is_closed);
  const closed = polls.filter((p) => p.is_closed).slice(0, CLOSED_SHOWN);

  return (
    <View className="gap-2">
      <View className="flex-row items-center justify-between">
        <Text accessibilityRole="header" className="text-lg font-bold text-foreground">
          Polls{open.length > 0 && ` · ${open.length}`}
        </Text>
        {canStart && <TextButton onPress={onNew}>New poll</TextButton>}
      </View>
      {polls.length === 0 && (
        <Hint>
          {canStart
            ? "Can't decide? Start a poll and let everyone vote for a pin."
            : "Share two or more pins with the room, then let everyone vote on where to go."}
        </Hint>
      )}
      {[...open, ...closed].map((poll) => (
        <PollCard
          key={poll.id}
          poll={poll}
          pins={pins}
          userId={userId}
          canManage={poll.owner_id === userId || isOwner}
          nameOf={nameOf}
          onChanged={onChanged}
          onFocusPin={onFocusPin}
        />
      ))}
    </View>
  );
}

function PollCard({
  poll,
  pins,
  userId,
  canManage,
  nameOf,
  onChanged,
  onFocusPin,
}: {
  poll: Poll;
  pins: Pin[];
  userId: string;
  canManage: boolean;
  nameOf: (userId: string) => string;
  onChanged: () => void;
  onFocusPin: (pinId: string) => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pinById = new Map(pins.map((p) => [p.id, p]));
  const options = tallyPoll(poll, userId, new Set(pinById.keys()));
  const total = options.reduce((sum, o) => sum + o.votes, 0);

  const run = async (what: string, action: () => Promise<void>) => {
    setBusy(what);
    setError(null);
    try {
      await action();
      onChanged();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <View className="gap-2 rounded-2xl bg-muted p-3">
      <View>
        <Text className="text-base font-semibold text-foreground">{poll.question}</Text>
        <Text className="text-sm text-muted-foreground">
          {poll.owner_id === userId ? "You" : nameOf(poll.owner_id)} · {total} {total === 1 ? "vote" : "votes"}
          {poll.is_closed && " · closed"}
        </Text>
      </View>
      {options.map((o) => {
        const pin = pinById.get(o.pinId)!;
        const voters = o.voters.map((id) => (id === userId ? "You" : nameOf(id))).join(", ");
        const won = poll.is_closed && o.leading;
        return (
          <View key={o.pinId} className="flex-row items-center">
            <Pressable
              accessibilityRole="radio"
              accessibilityLabel={`${pin.title}, ${o.votes} ${o.votes === 1 ? "vote" : "votes"}${won ? ", winner" : ""}`}
              accessibilityState={{ checked: o.mine, disabled: poll.is_closed || busy !== null }}
              disabled={poll.is_closed || busy !== null}
              onPress={() =>
                void run(o.pinId, () => (o.mine ? withdrawVote(poll.id, userId) : vote(poll.id, userId, o.pinId)))
              }
              className={`min-h-12 flex-1 flex-row items-center gap-3 overflow-hidden rounded-2xl border-2 bg-card px-3 py-1.5 active:opacity-70 ${o.mine ? "border-primary" : "border-transparent"}`}
            >
              <View
                className="absolute bottom-0 left-0 top-0 bg-accent"
                style={{ width: `${total > 0 ? (o.votes / total) * 100 : 0}%` }}
              />
              <PinBadge pin={pin} size={24} />
              <View className="flex-1">
                <Text className="text-base font-medium text-foreground" numberOfLines={1}>
                  {pin.title}
                </Text>
                {voters !== "" && (
                  <Text className="text-xs text-muted-foreground" numberOfLines={1}>
                    {voters}
                  </Text>
                )}
              </View>
              {busy === o.pinId ? (
                <ActivityIndicator size="small" />
              ) : (
                <>
                  {o.mine && <Icon as={Check} size={18} color="primary" />}
                  {won && <Icon as={Trophy} size={18} />}
                  <Text className="text-sm font-semibold text-foreground">{o.votes}</Text>
                </>
              )}
            </Pressable>
            <IconButton icon={MapPin} label={`Show ${pin.title} on the map`} onPress={() => onFocusPin(o.pinId)} />
          </View>
        );
      })}
      <ErrorText>{error}</ErrorText>
      {canManage && (
        <View className="flex-row gap-6">
          <TextButton onPress={() => void run("close", () => setPollClosed(poll.id, !poll.is_closed))}>
            {poll.is_closed ? "Reopen" : "Close poll"}
          </TextButton>
          <TextButton
            danger
            onPress={() =>
              confirm("Delete this poll?", "The poll and its votes are deleted for everyone.", "Delete", () =>
                void run("delete", () => deletePoll(poll.id)),
              )
            }
          >
            Delete
          </TextButton>
        </View>
      )}
    </View>
  );
}
