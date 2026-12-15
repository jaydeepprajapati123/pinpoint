"use client";

import { Loader2, MessageCircle, SendHorizontal, Trash2, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { MemberAvatar } from "@/components/member-avatar";
import { Button } from "@/components/ui/button";
import { MESSAGE_MAX, type ChatMessage } from "@pinpoint/core/chat";
import { friendlyError } from "@pinpoint/core/errors";
import { cn } from "@/lib/utils";

export type ChatAuthor = { name: string; color: string };

/** Round map button that opens the chat, with an unread count. */
export function ChatButton({ unread, onClick }: { unread: number; onClick: () => void }) {
  return (
    <Button
      variant="secondary"
      size="icon"
      className="map-glass pointer-events-auto relative size-11 rounded-full shadow-lg"
      onClick={onClick}
      aria-label={unread > 0 ? `Open chat, ${unread} unread` : "Open chat"}
      title="Chat"
    >
      <MessageCircle className="size-5" />
      {unread > 0 && (
        <span className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[11px] font-semibold text-primary-foreground tabular-nums">
          {unread > 99 ? "99+" : unread}
        </span>
      )}
    </Button>
  );
}

/** The room's chat: full screen on phones, a side card on wider screens. */
export function ChatPanel({
  messages,
  authorOf,
  currentUserId,
  isOwner,
  available,
  onSend,
  onDelete,
  onClose,
}: {
  messages: ChatMessage[];
  authorOf: (userId: string) => ChatAuthor;
  currentUserId: string;
  isOwner: boolean;
  /** False when the chat table doesn't exist yet. */
  available: boolean;
  onSend: (body: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const listRef = useRef<HTMLOListElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const lastId = messages.at(-1)?.id;

  // Stick to the newest message.
  useLayoutEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lastId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const send = async () => {
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    try {
      await onSend(body);
      setDraft("");
      inputRef.current?.focus();
    } catch (err) {
      toast.error(friendlyError(err));
    } finally {
      setSending(false);
    }
  };

  return (
    <section
      className="fixed inset-0 z-40 flex flex-col bg-background pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] md:absolute md:inset-auto md:top-[4.5rem] md:right-4 md:bottom-4 md:w-[360px] md:rounded-3xl md:border md:bg-card/95 md:p-0 md:shadow-xl md:backdrop-blur-xl"
      aria-label="Room chat"
    >
      <header className="flex items-center gap-2 border-b px-4 py-3">
        <MessageCircle className="size-5 text-primary" aria-hidden />
        <h2 className="flex-1 text-base font-semibold">Chat</h2>
        <Button variant="ghost" size="icon-sm" className="rounded-full" onClick={onClose} aria-label="Close chat">
          <X />
        </Button>
      </header>

      {!available ? (
        <div className="flex-1">
          <p className="m-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
            Chat isn&apos;t set up in the database yet. Run supabase/migrations/20261128010000_chat.sql in the
            Supabase SQL Editor.
          </p>
        </div>
      ) : (
        <ol ref={listRef} className="flex flex-1 flex-col gap-2 overflow-y-auto px-3 py-3" aria-live="polite">
          {messages.length === 0 && (
            <li className="m-auto max-w-56 text-center text-sm text-muted-foreground">
              No messages yet. Say hi, or tell everyone where you&apos;re headed.
            </li>
          )}
          {messages.map((m, i) => {
            const mine = m.user_id === currentUserId;
            const author = authorOf(m.user_id);
            const grouped = messages[i - 1]?.user_id === m.user_id;
            return (
              <li key={m.id} className={cn("group flex items-end gap-2", mine && "flex-row-reverse")}>
                {!mine &&
                  (grouped ? (
                    <span className="w-7 shrink-0" />
                  ) : (
                    <MemberAvatar name={author.name} color={author.color} className="size-7 text-[10px]" />
                  ))}
                <div className={cn("flex max-w-[78%] flex-col", mine ? "items-end" : "items-start")}>
                  {!mine && !grouped && (
                    <span className="px-1 text-[11px] font-medium text-muted-foreground">{author.name}</span>
                  )}
                  <p
                    className={cn(
                      "rounded-2xl px-3 py-1.5 text-sm break-words whitespace-pre-wrap",
                      mine ? "rounded-br-md bg-primary text-primary-foreground" : "rounded-bl-md bg-muted",
                    )}
                  >
                    {m.body}
                  </p>
                  <span className="px-1 text-[10px] text-muted-foreground tabular-nums">
                    {new Date(m.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                  </span>
                </div>
                {(mine || isOwner) && (
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    className="mb-4 shrink-0 rounded-full opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                    onClick={() => onDelete(m.id).catch((err) => toast.error(friendlyError(err)))}
                    aria-label="Delete message"
                    title="Delete message"
                  >
                    <Trash2 />
                  </Button>
                )}
              </li>
            );
          })}
        </ol>
      )}

      <form
        className="flex items-end gap-2 border-t p-3"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <textarea
          ref={inputRef}
          value={draft}
          onChange={(e) => setDraft(e.target.value.slice(0, MESSAGE_MAX))}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void send();
            }
          }}
          rows={1}
          placeholder={available ? "Message the room" : "Chat unavailable"}
          disabled={!available}
          aria-label="Message"
          className="max-h-32 min-h-10 flex-1 resize-none rounded-2xl border bg-background px-3 py-2 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        />
        <Button
          type="submit"
          size="icon"
          className="size-10 shrink-0 rounded-full"
          disabled={!available || sending || draft.trim() === ""}
          aria-label="Send"
        >
          {sending ? <Loader2 className="animate-spin" /> : <SendHorizontal />}
        </Button>
      </form>
    </section>
  );
}
