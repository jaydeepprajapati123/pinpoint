import { z } from "zod";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

/** Pin polls (20261128030000_polls.sql): vote for one of 2–6 shared pins. */

export const POLL_QUESTION_MAX = 120;
export const POLL_MIN_OPTIONS = 2;
export const POLL_MAX_OPTIONS = 6;

const pollRowSchema = z.object({
  id: z.string(),
  owner_id: z.string(),
  question: z.string(),
  pin_ids: z.array(z.string()),
  is_closed: z.boolean(),
  created_at: z.string(),
});
const voteRowSchema = z.object({ poll_id: z.string(), user_id: z.string(), pin_id: z.string() });

export type PollVote = z.infer<typeof voteRowSchema>;
export type Poll = z.infer<typeof pollRowSchema> & { votes: PollVote[] };
export const pollChangedSchema = z.object({ poll_id: z.string() });

const db = () => getSupabaseBrowserClient();

/** The room's polls, newest first, with their votes. */
export async function fetchPolls(roomId: string): Promise<Poll[]> {
  const [polls, votes] = await Promise.all([
    db()
      .from("polls")
      .select("id, owner_id, question, pin_ids, is_closed, created_at")
      .eq("room_id", roomId)
      .order("created_at", { ascending: false })
      .limit(30),
    db().from("poll_votes").select("poll_id, user_id, pin_id").eq("room_id", roomId),
  ]);
  if (polls.error) throw polls.error;
  if (votes.error) throw votes.error;
  const allVotes = votes.data.map((v) => voteRowSchema.parse(v));
  return polls.data.map((row) => {
    const poll = pollRowSchema.parse(row);
    return { ...poll, votes: allVotes.filter((v) => v.poll_id === poll.id) };
  });
}

export async function createPoll(roomId: string, question: string, pinIds: string[]): Promise<void> {
  const { error } = await db()
    .from("polls")
    .insert({ room_id: roomId, question: question.trim().slice(0, POLL_QUESTION_MAX), pin_ids: pinIds });
  if (error) throw error;
}

/** Votes for `pinId`, replacing any earlier vote in this poll. */
export async function vote(pollId: string, userId: string, pinId: string): Promise<void> {
  const changed = await db()
    .from("poll_votes")
    .update({ pin_id: pinId })
    .eq("poll_id", pollId)
    .eq("user_id", userId)
    .select("poll_id");
  if (changed.error) throw changed.error;
  if (changed.data.length > 0) return;
  const { error } = await db().from("poll_votes").insert({ poll_id: pollId, pin_id: pinId });
  if (error) throw error;
}

export async function withdrawVote(pollId: string, userId: string): Promise<void> {
  const { error } = await db().from("poll_votes").delete().eq("poll_id", pollId).eq("user_id", userId);
  if (error) throw error;
}

export async function setPollClosed(pollId: string, closed: boolean): Promise<void> {
  const { error } = await db().rpc("set_poll_closed", { p_poll_id: pollId, p_closed: closed });
  if (error) throw error;
}

export async function deletePoll(pollId: string): Promise<void> {
  const { error } = await db().from("polls").delete().eq("id", pollId);
  if (error) throw error;
}

export type PollOption = { pinId: string; votes: number; voters: string[]; mine: boolean; leading: boolean };

/** Vote counts per option (in the poll's order), skipping options whose pin is gone. */
export function tallyPoll(poll: Poll, currentUserId: string, visiblePinIds: ReadonlySet<string>): PollOption[] {
  const options = poll.pin_ids.filter((id) => visiblePinIds.has(id));
  const counted = options.map((pinId) => {
    const voters = poll.votes.filter((v) => v.pin_id === pinId);
    return { pinId, votes: voters.length, voters: voters.map((v) => v.user_id), mine: voters.some((v) => v.user_id === currentUserId) };
  });
  const top = Math.max(0, ...counted.map((o) => o.votes));
  return counted.map((o) => ({ ...o, leading: top > 0 && o.votes === top }));
}
