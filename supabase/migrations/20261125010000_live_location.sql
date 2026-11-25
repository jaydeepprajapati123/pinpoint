-- Phase 2: live location.
--
-- Members write their position only through update_my_location(). A trigger relays every change
-- to the private Realtime channel "room:<room_id>" (Broadcast from Database), so the user_id in each
-- message comes from the database, not from the sending browser. The table keeps one row per
-- sharing member (last-known position only, no history) so people who open the room later see
-- everyone straight away.

create table public.member_locations (
  room_id     uuid not null,
  user_id     uuid not null,
  lat         double precision not null check (lat between -90 and 90),
  lng         double precision not null check (lng between -180 and 180),
  accuracy_m  real check (accuracy_m >= 0),
  heading     real check (heading >= 0 and heading < 360),
  speed_mps   real check (speed_mps >= 0),
  updated_at  timestamptz not null default now(),
  primary key (room_id, user_id),
  -- Leaving or being removed from the room deletes the position.
  foreign key (room_id, user_id) references public.room_members (room_id, user_id) on delete cascade
);

-- ---------------------------------------------------------------------------
-- RPC
-- ---------------------------------------------------------------------------

-- Stores the caller's position in a room where they have sharing turned on.
-- Returns false when the update was dropped because the previous one is under a second old.
create or replace function public.update_my_location(
  p_room_id    uuid,
  p_lat        double precision,
  p_lng        double precision,
  p_accuracy_m real default null,
  p_heading    real default null,
  p_speed_mps  real default null
)
returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  stored boolean;
begin
  if uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  if not exists (
    select 1 from public.room_members
    where room_id = p_room_id and user_id = uid and is_sharing
  ) then
    raise exception 'not_sharing' using errcode = 'P0001';
  end if;

  insert into public.member_locations (room_id, user_id, lat, lng, accuracy_m, heading, speed_mps)
  values (p_room_id, uid, p_lat, p_lng, p_accuracy_m, p_heading, p_speed_mps)
  on conflict (room_id, user_id) do update set
    lat        = excluded.lat,
    lng        = excluded.lng,
    accuracy_m = excluded.accuracy_m,
    heading    = excluded.heading,
    speed_mps  = excluded.speed_mps,
    updated_at = now()
  where public.member_locations.updated_at < now() - interval '1 second'
  returning true into stored;

  -- Sharing counts as activity, so the room doesn't expire mid-trip. Throttled to limit writes.
  update public.rooms set last_active_at = now()
  where id = p_room_id and last_active_at < now() - interval '5 minutes';

  return coalesce(stored, false);
end;
$$;

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------

-- Turning sharing off removes the stored position.
create or replace function public.clear_location_when_sharing_stops()
returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.member_locations where room_id = new.room_id and user_id = new.user_id;
  return null;
end;
$$;

create trigger room_members_clear_location
  after update of is_sharing on public.room_members
  for each row when (old.is_sharing and not new.is_sharing)
  execute function public.clear_location_when_sharing_stops();

-- Relays position changes to everyone subscribed to the room's private channel.
create or replace function public.broadcast_member_location()
returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    perform realtime.send(
      jsonb_build_object('user_id', old.user_id),
      'location_removed',
      'room:' || old.room_id::text,
      true
    );
    return old;
  end if;

  perform realtime.send(to_jsonb(new) - 'room_id', 'location', 'room:' || new.room_id::text, true);
  return new;
end;
$$;

create trigger member_locations_broadcast
  after insert or update or delete on public.member_locations
  for each row execute function public.broadcast_member_location();

-- ---------------------------------------------------------------------------
-- Privileges + RLS
-- ---------------------------------------------------------------------------

revoke all on public.member_locations from anon, authenticated;
grant select on public.member_locations to authenticated;

alter table public.member_locations enable row level security;

create policy "member_locations: members read" on public.member_locations
  for select to authenticated
  using (public.is_room_member(room_id));

-- Writes go through update_my_location(); deletes happen via the triggers and cascades above.

-- ---------------------------------------------------------------------------
-- Realtime authorization for the private "room:<uuid>" channels
-- ---------------------------------------------------------------------------

-- Returns null for any topic that isn't exactly "room:<uuid>", so a bad topic can't raise a cast error.
create or replace function public.room_id_from_topic(p_topic text)
returns uuid
language sql immutable set search_path = '' as $$
  select case
    when p_topic ~ '^room:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then substr(p_topic, 6)::uuid
  end;
$$;

-- Members receive broadcasts (positions, sent by the triggers above) and presence (who's online).
create policy "room channel: members receive" on realtime.messages
  for select to authenticated
  using (
    realtime.messages.extension in ('broadcast', 'presence')
    and public.is_room_member(public.room_id_from_topic(realtime.topic()))
  );

-- Members may announce their own presence. There is deliberately no policy for sending
-- broadcasts, so a browser can't post a position on someone else's behalf.
create policy "room channel: members track presence" on realtime.messages
  for insert to authenticated
  with check (
    realtime.messages.extension = 'presence'
    and public.is_room_member(public.room_id_from_topic(realtime.topic()))
  );

-- New functions get Supabase's default EXECUTE grants; allow-list again.
revoke execute on function
  public.update_my_location(uuid, double precision, double precision, real, real, real),
  public.clear_location_when_sharing_stops(),
  public.broadcast_member_location(),
  public.room_id_from_topic(text)
from public, anon, authenticated;

grant execute on function
  public.update_my_location(uuid, double precision, double precision, real, real, real),
  public.room_id_from_topic(text)
to authenticated;
