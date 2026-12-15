import { MESSAGE_MAX, type ChatMessage } from "@pinpoint/core/chat";
import { friendlyError } from "@pinpoint/core/errors";
import { initials } from "@pinpoint/core/members";
import SendHorizontal from "lucide-react-native/icons/send-horizontal";
import { memo, useCallback, useMemo, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, Text, TextInput, View } from "react-native";
import { confirm } from "@/lib/confirm";
import { Icon } from "./icon";
import { Panel } from "./panel";
import { ErrorText, Hint, Notice } from "./ui";

export type ChatAuthor = { name: string; color: string };

export function ChatPanel({
  messages,
  authorOf,
  userId,
  isOwner,
  available,
  onSend,
  onDelete,
  onClose,
}: {
  /** Oldest first. */
  messages: ChatMessage[];
  authorOf: (userId: string) => ChatAuthor;
  userId: string;
  /** The room owner may delete anyone's messages. */
  isOwner: boolean;
  /** False when the chat table doesn't exist yet. */
  available: boolean;
  onSend: (body: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const body = draft.trim();

  const send = async () => {
    if (!body || sending) return;
    setSending(true);
    setError(null);
    try {
      await onSend(body);
      // Keep anything typed while it was sending.
      setDraft((now) => (now.trim() === body ? "" : now));
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setSending(false);
    }
  };

  const askToDelete = useCallback(
    (message: ChatMessage) =>
      confirm("Delete this message?", "It disappears for everyone in the room.", "Delete", () => {
        setError(null);
        onDelete(message.id).catch((err) => setError(friendlyError(err)));
      }),
    [onDelete],
  );

  // Newest first in an upside-down list, which keeps the newest in view by itself.
  const newestFirst = useMemo(() => [...messages].reverse(), [messages]);

  return (
    <Panel title="Chat" onClose={onClose} scroll={false}>
      {messages.length === 0 ? (
        // A list that's upside down would show this upside down too.
        <View className="flex-1 items-center justify-center p-8">
          {available ? (
            <Hint>No messages yet. Say hi, or tell everyone where you&apos;re headed.</Hint>
          ) : (
            <Notice>Chat isn&apos;t available right now. Check your connection and try again.</Notice>
          )}
        </View>
      ) : (
        <FlatList
          inverted
          data={newestFirst}
          keyExtractor={(m) => m.id}
          className="flex-1"
          contentContainerClassName="gap-2 px-3 py-3"
          keyboardShouldPersistTaps="handled"
          renderItem={({ item, index }) => (
            <Message
              message={item}
              author={authorOf(item.user_id)}
              mine={item.user_id === userId}
              // The one above it on screen is the next one in the data.
              startsGroup={newestFirst[index + 1]?.user_id !== item.user_id}
              onDelete={item.user_id === userId || isOwner ? askToDelete : undefined}
            />
          )}
        />
      )}
      <View className="gap-2 border-t border-border p-3">
        <ErrorText>{error}</ErrorText>
        <View className="flex-row items-end gap-2">
          <TextInput
            accessibilityLabel="Message"
            placeholder="Message the room"
            value={draft}
            onChangeText={setDraft}
            maxLength={MESSAGE_MAX}
            editable={available}
            multiline
            className="max-h-32 min-h-12 flex-1 rounded-3xl border border-input bg-card px-4 py-3 text-base text-foreground"
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Send"
            accessibilityState={{ disabled: !body || sending, busy: sending }}
            disabled={!body || sending}
            onPress={() => void send()}
            className={`size-12 items-center justify-center rounded-full bg-primary active:opacity-80 ${body && !sending ? "" : "opacity-50"}`}
          >
            {sending ? <ActivityIndicator /> : <Icon as={SendHorizontal} color="primary-foreground" />}
          </Pressable>
        </View>
      </View>
    </Panel>
  );
}

const Message = memo(function Message({
  message,
  author,
  mine,
  startsGroup,
  onDelete,
}: {
  message: ChatMessage;
  author: ChatAuthor;
  mine: boolean;
  startsGroup: boolean;
  /** Undefined when you may not delete it. */
  onDelete: ((message: ChatMessage) => void) | undefined;
}) {
  const time = new Date(message.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return (
    <View className={`flex-row items-end gap-2 ${mine ? "justify-end" : ""}`}>
      {!mine && (
        <View
          className="size-7 items-center justify-center rounded-full"
          style={startsGroup ? { backgroundColor: author.color } : undefined}
        >
          {startsGroup && (
            <Text allowFontScaling={false} className="text-[10px] font-bold text-white">
              {initials(author.name)}
            </Text>
          )}
        </View>
      )}
      <View className={`max-w-[78%] gap-0.5 ${mine ? "items-end" : "items-start"}`}>
        {!mine && startsGroup && <Text className="px-1 text-xs font-medium text-muted-foreground">{author.name}</Text>}
        <Pressable
          accessibilityLabel={`${mine ? "You" : author.name}: ${message.body}, ${time}`}
          accessibilityHint={onDelete && "Hold to delete"}
          accessibilityActions={onDelete && [{ name: "longpress", label: "Delete" }]}
          onAccessibilityAction={onDelete && (() => onDelete(message))}
          onLongPress={onDelete && (() => onDelete(message))}
          className={`rounded-2xl px-3 py-2 ${mine ? "rounded-br-md bg-primary" : "rounded-bl-md bg-muted"} ${onDelete ? "active:opacity-70" : ""}`}
        >
          <Text className={`text-base ${mine ? "text-primary-foreground" : "text-foreground"}`}>{message.body}</Text>
        </Pressable>
        <Text className="px-1 text-xs text-muted-foreground">{time}</Text>
      </View>
    </View>
  );
});
