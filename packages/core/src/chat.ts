import { z } from "zod";
import { getSupabase } from "@pinpoint/core/platform";

/** Room chat messages (20261128010000_chat.sql). */

export const MESSAGE_MAX = 500;
/** How many of the newest messages to load when the room opens. */
export const MESSAGE_HISTORY = 100;

export const messageRowSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  body: z.string(),
  created_at: z.string(),
});
export type ChatMessage = z.infer<typeof messageRowSchema>;
export const messageRemovedSchema = z.object({ id: z.string() });

const COLUMNS = "id, user_id, body, created_at";
const db = getSupabase;

/** The newest messages, oldest first. */
export async function fetchMessages(roomId: string): Promise<ChatMessage[]> {
  const { data, error } = await db()
    .from("messages")
    .select(COLUMNS)
    .eq("room_id", roomId)
    .order("created_at", { ascending: false })
    .limit(MESSAGE_HISTORY);
  if (error) throw error;
  return data.map((row) => messageRowSchema.parse(row)).reverse();
}

export async function sendMessage(roomId: string, body: string): Promise<ChatMessage> {
  const { data, error } = await db()
    .from("messages")
    .insert({ room_id: roomId, body: body.trim().slice(0, MESSAGE_MAX) })
    .select(COLUMNS)
    .single();
  if (error) throw error;
  return messageRowSchema.parse(data);
}

export async function deleteMessage(id: string): Promise<void> {
  const { error } = await db().from("messages").delete().eq("id", id);
  if (error) throw error;
}

/**
 * Messages from other people after `since` (a message's `created_at`, or "" for all of them). Compared
 * by time rather than by position, so deleting the last message you read doesn't make old ones new.
 */
export function messagesSince(list: ChatMessage[], since: string, currentUserId: string): ChatMessage[] {
  return list.filter((m) => m.user_id !== currentUserId && m.created_at.localeCompare(since) > 0);
}

/** Adds or replaces messages by id, keeping them in time order and at most `MESSAGE_HISTORY * 2`. */
export function mergeMessages(list: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const byId = new Map(list.map((m) => [m.id, m]));
  for (const m of incoming) byId.set(m.id, m);
  return [...byId.values()]
    .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))
    .slice(-MESSAGE_HISTORY * 2);
}
