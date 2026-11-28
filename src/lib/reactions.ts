import { z } from "zod";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

/** Emoji reactions on pins (20261128020000_pin_reactions.sql). Must match the table's check. */
export const REACTIONS = ["👍", "❤️", "😂", "😮", "👀", "🎉"] as const;
export type ReactionEmoji = (typeof REACTIONS)[number];

export const reactionSchema = z.object({
  pin_id: z.string(),
  user_id: z.string(),
  emoji: z.enum(REACTIONS),
});
export type Reaction = z.infer<typeof reactionSchema>;

export const reactionKey = (r: Reaction) => `${r.pin_id}|${r.user_id}|${r.emoji}`;

const db = () => getSupabaseBrowserClient();

export async function fetchReactions(roomId: string): Promise<Reaction[]> {
  const { data, error } = await db().from("pin_reactions").select("pin_id, user_id, emoji").eq("room_id", roomId);
  if (error) throw error;
  return data.flatMap((row) => {
    const parsed = reactionSchema.safeParse(row);
    return parsed.success ? [parsed.data] : [];
  });
}

export async function addReaction(pinId: string, emoji: ReactionEmoji): Promise<void> {
  const { error } = await db().from("pin_reactions").insert({ pin_id: pinId, emoji });
  // Already there (double tap, another tab): fine.
  if (error && error.code !== "23505") throw error;
}

export async function removeReaction(pinId: string, userId: string, emoji: ReactionEmoji): Promise<void> {
  const { error } = await db()
    .from("pin_reactions")
    .delete()
    .eq("pin_id", pinId)
    .eq("user_id", userId)
    .eq("emoji", emoji);
  if (error) throw error;
}

export type ReactionSummary = { emoji: ReactionEmoji; count: number; mine: boolean; names: string[] };

/** Per pin: each emoji's count, whether you used it, and who did (in REACTIONS order). */
export function summarizeReactions(
  reactions: Iterable<Reaction>,
  currentUserId: string,
  nameOf: (userId: string) => string,
): Map<string, ReactionSummary[]> {
  const byPin = new Map<string, Map<ReactionEmoji, ReactionSummary>>();
  for (const r of reactions) {
    let pin = byPin.get(r.pin_id);
    if (!pin) byPin.set(r.pin_id, (pin = new Map()));
    const s = pin.get(r.emoji) ?? { emoji: r.emoji, count: 0, mine: false, names: [] };
    s.count += 1;
    s.mine ||= r.user_id === currentUserId;
    s.names.push(r.user_id === currentUserId ? "You" : nameOf(r.user_id));
    pin.set(r.emoji, s);
  }
  const out = new Map<string, ReactionSummary[]>();
  for (const [pinId, m] of byPin) {
    out.set(
      pinId,
      REACTIONS.flatMap((e) => (m.has(e) ? [m.get(e)!] : [])),
    );
  }
  return out;
}
