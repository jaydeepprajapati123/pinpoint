-- Phase 3: pins with messages.
--
-- A pin is either private (only its creator can see it) or shared with the room. Clients write pins
-- directly; RLS and column grants decide what they may write. Changes to shared pins are relayed to
-- the room's private Realtime channel by a trigger, the same way as member positions. Private pins
-- are never broadcast.
--
-- Pins belong to a membership: leaving or being removed from a room deletes your pins in it.

create table public.pins (
  id          uuid primary key default gen_random_uuid(),
  room_id     uuid not null,
  owner_id    uuid not null default auth.uid(),
  lat         double precision not null check (lat between -90 and 90),
  lng         double precision not null check (lng between -180 and 180),
  title       text not null check (char_length(btrim(title)) between 1 and 60),
  message     text not null default '' check (char_length(message) <= 500),
  icon        text not null default 'pin' check (
                icon in ('pin', 'flag', 'star', 'food', 'coffee', 'hotel', 'fuel', 'parking', 'camera', 'home', 'alert')
              ),
  color       text not null default '#ef4444' check (color ~ '^#[0-9a-f]{6}$'),
  visibility  text not null default 'private' check (visibility in ('private', 'room')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  foreign key (room_id, owner_id) references public.room_members (room_id, user_id) on delete cascade
);

create index pins_room_id_idx on public.pins (room_id);

-- Max pins one member can have in one room.
create or replace function public.max_pins_per_member() returns int
language sql immutable as $$ select 200 $$;

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------

create or replace function public.pins_before_write()
returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if (select count(*) from public.pins where room_id = new.room_id and owner_id = new.owner_id)
       >= public.max_pins_per_member() then
      raise exception 'too_many_pins' using errcode = 'P0001';
    end if;
  else
    new.updated_at := now();
  end if;
  new.title := btrim(new.title);
  new.message := btrim(new.message);
  return new;
end;
$$;

create trigger pins_before_write
  before insert or update on public.pins
  for each row execute function public.pins_before_write();

-- Relays shared pins to the room channel:
--   pin_upserted  full row (minus room_id) when a shared pin is created or changed
--   pin_removed   { id } when a shared pin is deleted or made private
create or replace function public.broadcast_pin()
returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op in ('INSERT', 'UPDATE') and new.visibility = 'room' then
    perform realtime.send(to_jsonb(new) - 'room_id', 'pin_upserted', 'room:' || new.room_id::text, true);
  elsif tg_op in ('UPDATE', 'DELETE') and old.visibility = 'room' then
    perform realtime.send(jsonb_build_object('id', old.id), 'pin_removed', 'room:' || old.room_id::text, true);
  end if;

  -- Adding pins counts as activity, so the room doesn't expire. Throttled to limit writes.
  if tg_op = 'INSERT' then
    update public.rooms set last_active_at = now()
    where id = new.room_id and last_active_at < now() - interval '5 minutes';
  end if;

  return null;
end;
$$;

create trigger pins_broadcast
  after insert or update or delete on public.pins
  for each row execute function public.broadcast_pin();

-- ---------------------------------------------------------------------------
-- Privileges + RLS
-- ---------------------------------------------------------------------------

revoke all on public.pins from anon, authenticated;
grant select, delete on public.pins to authenticated;
-- owner_id is filled in from the session; room_id and owner_id can't be changed later.
grant insert (room_id, lat, lng, title, message, icon, color, visibility) on public.pins to authenticated;
grant update (lat, lng, title, message, icon, color, visibility) on public.pins to authenticated;

alter table public.pins enable row level security;

create policy "pins: read shared pins and your own" on public.pins
  for select to authenticated
  using (public.is_room_member(room_id) and (visibility = 'room' or owner_id = auth.uid()));

create policy "pins: members add their own" on public.pins
  for insert to authenticated
  with check (owner_id = auth.uid() and public.is_room_member(room_id));

create policy "pins: owners edit" on public.pins
  for update to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

-- Creators delete their pins; the room owner can also remove shared pins (moderation).
create policy "pins: owners and room owner delete" on public.pins
  for delete to authenticated
  using (
    owner_id = auth.uid()
    or (
      visibility = 'room'
      and exists (select 1 from public.rooms r where r.id = room_id and r.owner_id = auth.uid())
    )
  );

revoke execute on function
  public.max_pins_per_member(),
  public.pins_before_write(),
  public.broadcast_pin()
from public, anon, authenticated;
