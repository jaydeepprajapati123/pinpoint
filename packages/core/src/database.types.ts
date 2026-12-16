// Hand-written to match supabase/migrations. Once you have the Supabase CLI linked,
// regenerate with: npx supabase gen types typescript --linked > src/lib/supabase/database.types.ts

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type ProfileRow = {
  id: string;
  display_name: string;
  avatar_color: string;
  created_at: string;
  updated_at: string;
};

type RoomRow = {
  id: string;
  code: string;
  name: string;
  owner_id: string;
  created_at: string;
  last_active_at: string;
  /** Added by 20261128000000_room_lock.sql; missing before that migration runs. */
  is_locked?: boolean;
};

type RoomMemberRow = {
  room_id: string;
  user_id: string;
  role: "owner" | "member";
  is_sharing: boolean;
  joined_at: string;
};

type MemberLocationRow = {
  room_id: string;
  user_id: string;
  lat: number;
  lng: number;
  accuracy_m: number | null;
  heading: number | null;
  speed_mps: number | null;
  updated_at: string;
  /** Added by 20261215000000_sos_and_push.sql; missing before that migration runs. */
  battery_pct?: number | null;
  is_charging?: boolean | null;
};

type SosAlertRow = {
  room_id: string;
  user_id: string;
  lat: number;
  lng: number;
  accuracy_m: number | null;
  started_at: string;
  updated_at: string;
};

export type PinIcon =
  | "pin" | "flag" | "star" | "food" | "coffee" | "hotel" | "fuel" | "parking" | "camera" | "home" | "alert";
export type PinVisibility = "private" | "room";

type PinRow = {
  id: string;
  room_id: string;
  owner_id: string;
  lat: number;
  lng: number;
  title: string;
  message: string;
  icon: PinIcon;
  color: string;
  visibility: PinVisibility;
  created_at: string;
  updated_at: string;
};

type PinInsert = Pick<PinRow, "room_id" | "lat" | "lng" | "title"> &
  Partial<Pick<PinRow, "message" | "icon" | "color" | "visibility">>;
type PinUpdate = Partial<Pick<PinRow, "lat" | "lng" | "title" | "message" | "icon" | "color" | "visibility">>;

type MessageRow = {
  id: string;
  room_id: string;
  user_id: string;
  body: string;
  created_at: string;
};

type PinReactionRow = {
  pin_id: string;
  room_id: string;
  user_id: string;
  emoji: string;
  created_at: string;
};

type PollRow = {
  id: string;
  room_id: string;
  owner_id: string;
  question: string;
  pin_ids: string[];
  is_closed: boolean;
  created_at: string;
};

type PollVoteRow = {
  poll_id: string;
  room_id: string;
  user_id: string;
  pin_id: string;
  voted_at: string;
};

type SosArgs = { p_room_id: string; p_lat: number; p_lng: number; p_accuracy_m: number | null };

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: ProfileRow;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      rooms: {
        Row: RoomRow;
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "rooms_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      room_members: {
        Row: RoomMemberRow;
        Insert: never;
        Update: { is_sharing?: boolean };
        Relationships: [
          {
            foreignKeyName: "room_members_room_id_fkey";
            columns: ["room_id"];
            isOneToOne: false;
            referencedRelation: "rooms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "room_members_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      member_locations: {
        Row: MemberLocationRow;
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "member_locations_room_id_user_id_fkey";
            columns: ["room_id", "user_id"];
            isOneToOne: true;
            referencedRelation: "room_members";
            referencedColumns: ["room_id", "user_id"];
          },
        ];
      };
      pins: {
        Row: PinRow;
        Insert: PinInsert;
        Update: PinUpdate;
        Relationships: [
          {
            foreignKeyName: "pins_room_id_owner_id_fkey";
            columns: ["room_id", "owner_id"];
            isOneToOne: false;
            referencedRelation: "room_members";
            referencedColumns: ["room_id", "user_id"];
          },
        ];
      };
      polls: {
        Row: PollRow;
        Insert: Pick<PollRow, "room_id" | "question" | "pin_ids">;
        Update: never;
        Relationships: [];
      };
      poll_votes: {
        Row: PollVoteRow;
        Insert: Pick<PollVoteRow, "poll_id" | "pin_id">;
        Update: Pick<PollVoteRow, "pin_id">;
        Relationships: [];
      };
      pin_reactions: {
        Row: PinReactionRow;
        Insert: Pick<PinReactionRow, "pin_id" | "emoji">;
        Update: never;
        Relationships: [];
      };
      sos_alerts: {
        Row: SosAlertRow;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      messages: {
        Row: MessageRow;
        Insert: Pick<MessageRow, "room_id" | "body">;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "messages_room_id_user_id_fkey";
            columns: ["room_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "room_members";
            referencedColumns: ["room_id", "user_id"];
          },
        ];
      };
    };
    Views: { [_ in never]: never };
    Functions: {
      set_profile: { Args: { p_display_name: string }; Returns: ProfileRow };
      create_room: { Args: { p_name: string }; Returns: RoomRow };
      join_room: { Args: { p_code: string }; Returns: Json };
      leave_room: { Args: { p_room_id: string }; Returns: undefined };
      regenerate_room_code: { Args: { p_room_id: string }; Returns: string };
      set_room_locked: { Args: { p_room_id: string; p_locked: boolean }; Returns: undefined };
      set_poll_closed: { Args: { p_poll_id: string; p_closed: boolean }; Returns: undefined };
      is_room_member: { Args: { p_room_id: string }; Returns: boolean };
      shares_room_with: { Args: { p_user_id: string }; Returns: boolean };
      consume_rate_limit: { Args: { p_bucket: string; p_window_seconds: number }; Returns: number };
      update_my_location: {
        Args: {
          p_room_id: string;
          p_lat: number;
          p_lng: number;
          p_accuracy_m?: number | null;
          p_heading?: number | null;
          p_speed_mps?: number | null;
        };
        Returns: boolean;
      };
      update_my_battery: { Args: { p_room_id: string; p_pct: number; p_charging: boolean }; Returns: boolean };
      send_sos: { Args: SosArgs; Returns: undefined };
      move_sos: { Args: SosArgs; Returns: boolean };
      end_sos: { Args: { p_room_id: string }; Returns: undefined };
      register_push_token: { Args: { p_token: string }; Returns: undefined };
      unregister_push_token: { Args: { p_token: string }; Returns: undefined };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};

export type Profile = ProfileRow;
export type Room = RoomRow;
export type RoomMember = RoomMemberRow;
export type MemberLocationRecord = MemberLocationRow;
export type PinRecord = PinRow;
