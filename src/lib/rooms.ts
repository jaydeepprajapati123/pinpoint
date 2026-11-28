import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type { Room, RoomMember } from "@/lib/supabase/database.types";
import { joinRoomResultSchema, type JoinRoomResult } from "@/lib/schemas";

/** Rooms untouched for this long are treated as expired (matches public.room_ttl()). */
export const ROOM_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export type MemberWithProfile = Pick<RoomMember, "user_id" | "role" | "is_sharing" | "joined_at"> & {
  profile: { display_name: string; avatar_color: string } | null;
};

export type MyRoom = {
  role: RoomMember["role"];
  room: Pick<Room, "id" | "code" | "name" | "last_active_at">;
};

const db = () => getSupabaseBrowserClient();

export async function createRoom(name: string): Promise<Room> {
  const { data, error } = await db().rpc("create_room", { p_name: name });
  if (error) throw error;
  return data;
}

export async function joinRoom(code: string): Promise<JoinRoomResult> {
  const { data, error } = await db().rpc("join_room", { p_code: code });
  if (error) throw error;
  return joinRoomResultSchema.parse(data);
}

export async function leaveRoom(roomId: string): Promise<void> {
  const { error } = await db().rpc("leave_room", { p_room_id: roomId });
  if (error) throw error;
}

export async function regenerateRoomCode(roomId: string): Promise<string> {
  const { data, error } = await db().rpc("regenerate_room_code", { p_room_id: roomId });
  if (error) throw error;
  return data;
}

export async function setRoomLocked(roomId: string, locked: boolean): Promise<void> {
  const { error } = await db().rpc("set_room_locked", { p_room_id: roomId, p_locked: locked });
  if (error) throw error;
}

export async function removeMember(roomId: string, userId: string): Promise<void> {
  const { error } = await db().from("room_members").delete().eq("room_id", roomId).eq("user_id", userId);
  if (error) throw error;
}

export async function closeRoom(roomId: string): Promise<void> {
  const { error } = await db().from("rooms").delete().eq("id", roomId);
  if (error) throw error;
}

/** Returns null when the room is gone or the caller is no longer a member (RLS hides it). */
export async function fetchRoom(roomId: string): Promise<Room | null> {
  const { data, error } = await db().from("rooms").select("*").eq("id", roomId).maybeSingle();
  if (error) throw error;
  return data;
}

export async function fetchMembers(roomId: string): Promise<MemberWithProfile[]> {
  const { data, error } = await db()
    .from("room_members")
    .select("user_id, role, is_sharing, joined_at, profile:profiles(display_name, avatar_color)")
    .eq("room_id", roomId)
    .order("joined_at", { ascending: true });
  if (error) throw error;
  return data;
}

export async function fetchMyRooms(userId: string): Promise<MyRoom[]> {
  const activeSince = new Date(Date.now() - ROOM_TTL_MS).toISOString();
  const { data, error } = await db()
    .from("room_members")
    .select("role, room:rooms!inner(id, code, name, last_active_at)")
    .eq("user_id", userId)
    .gt("room.last_active_at", activeSince)
    .order("joined_at", { ascending: false });
  if (error) throw error;
  return data;
}
