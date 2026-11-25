-- Phase 1: profiles, rooms, membership, join-by-code.
-- All writes that need validation (create / join / leave / regenerate code)
-- go through SECURITY DEFINER functions; tables are read through RLS.

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  display_name  text not null check (char_length(btrim(display_name)) between 1 and 40),
  avatar_color  text not null default (
    (array['#ef4444','#f97316','#eab308','#22c55e','#14b8a6',
           '#3b82f6','#6366f1','#a855f7','#ec4899','#64748b'])[1 + floor(random() * 10)::int]
  ) check (avatar_color ~ '^#[0-9a-f]{6}$'),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table public.rooms (
  id              uuid primary key default gen_random_uuid(),
  -- 8 chars from an alphabet without look-alikes (0/O, 1/I/L).
  code            text not null unique check (code ~ '^[A-HJKMNP-Z2-9]{8}$'),
  name            text not null check (char_length(btrim(name)) between 1 and 60),
  owner_id        uuid not null references public.profiles (id) on delete cascade,
  created_at      timestamptz not null default now(),
  last_active_at  timestamptz not null default now()
);

create table public.room_members (
  room_id     uuid not null references public.rooms (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  role        text not null default 'member' check (role in ('owner', 'member')),
  is_sharing  boolean not null default false,
  joined_at   timestamptz not null default now(),
  primary key (room_id, user_id)
);

create index room_members_user_id_idx on public.room_members (user_id);

-- Failed join attempts, used to rate-limit code guessing. Never exposed to clients.
create table public.join_attempts (
  id            bigint generated always as identity primary key,
  user_id       uuid not null,
  attempted_at  timestamptz not null default now()
);

create index join_attempts_user_time_idx on public.join_attempts (user_id, attempted_at desc);

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

-- Rooms with no activity for this long are treated as gone.
create or replace function public.room_ttl() returns interval
language sql immutable as $$ select interval '7 days' $$;

-- SECURITY DEFINER so RLS policies can call it without recursing into room_members' own policy.
create or replace function public.is_room_member(p_room_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.room_members m
    where m.room_id = p_room_id and m.user_id = auth.uid()
  );
$$;

create or replace function public.shares_room_with(p_user_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.room_members mine
    join public.room_members theirs on theirs.room_id = mine.room_id
    where mine.user_id = auth.uid() and theirs.user_id = p_user_id
  );
$$;

-- Uniform random code via rejection sampling (31-char alphabet, no modulo bias).
create or replace function public.generate_room_code() returns text
language plpgsql volatile set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  n constant int := 31;
  result text := '';
  b int;
begin
  while char_length(result) < 8 loop
    b := get_byte(extensions.gen_random_bytes(1), 0);
    if b < 248 then -- 248 = 31 * 8, largest multiple of 31 below 256
      result := result || substr(alphabet, 1 + (b % n), 1);
    end if;
  end loop;
  return result;
end;
$$;

create or replace function public.normalize_room_code(p_code text) returns text
language sql immutable as $$
  select upper(regexp_replace(coalesce(p_code, ''), '[\s-]', '', 'g'));
$$;

create or replace function public.require_profile() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if not exists (select 1 from public.profiles where id = uid) then
    raise exception 'profile_required' using errcode = 'P0001';
  end if;
  return uid;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------

-- Create or rename the caller's profile (works for anonymous users too).
create or replace function public.set_profile(p_display_name text)
returns public.profiles
language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  result public.profiles;
begin
  if uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  insert into public.profiles (id, display_name)
  values (uid, btrim(p_display_name))
  on conflict (id) do update
    set display_name = excluded.display_name, updated_at = now()
  returning * into result;

  return result;
end;
$$;

create or replace function public.create_room(p_name text)
returns public.rooms
language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := public.require_profile();
  new_room public.rooms;
  attempts int := 0;
begin
  if (select count(*) from public.rooms where owner_id = uid
        and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'too_many_rooms' using errcode = 'P0001';
  end if;

  loop
    attempts := attempts + 1;
    begin
      insert into public.rooms (code, name, owner_id)
      values (public.generate_room_code(), btrim(p_name), uid)
      returning * into new_room;
      exit;
    exception when unique_violation then
      if attempts >= 5 then raise; end if;
    end;
  end loop;

  insert into public.room_members (room_id, user_id, role)
  values (new_room.id, uid, 'owner');

  return new_room;
end;
$$;

-- Returns jsonb instead of raising, so failed attempts are recorded (a raise would roll them back).
--   { "status": "ok", "room_id": ..., "code": ... }
--   { "status": "not_found" } | { "status": "rate_limited" }
create or replace function public.join_room(p_code text)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := public.require_profile();
  normalized text := public.normalize_room_code(p_code);
  target public.rooms;
begin
  if (select count(*) from public.join_attempts
        where user_id = uid and attempted_at > now() - interval '10 minutes') >= 10 then
    return jsonb_build_object('status', 'rate_limited');
  end if;

  select * into target from public.rooms
  where code = normalized and last_active_at > now() - public.room_ttl();

  if target.id is null then
    insert into public.join_attempts (user_id) values (uid);
    return jsonb_build_object('status', 'not_found');
  end if;

  insert into public.room_members (room_id, user_id)
  values (target.id, uid)
  on conflict (room_id, user_id) do nothing;

  update public.rooms set last_active_at = now() where id = target.id;

  return jsonb_build_object('status', 'ok', 'room_id', target.id, 'code', target.code);
end;
$$;

-- Leaving as owner hands the room to the longest-standing member, or deletes it if empty.
create or replace function public.leave_room(p_room_id uuid)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  was_owner boolean;
  successor uuid;
begin
  delete from public.room_members
  where room_id = p_room_id and user_id = uid
  returning role = 'owner' into was_owner;

  if not coalesce(was_owner, false) then
    return;
  end if;

  select user_id into successor from public.room_members
  where room_id = p_room_id
  order by joined_at asc
  limit 1;

  if successor is null then
    delete from public.rooms where id = p_room_id;
  else
    update public.room_members set role = 'owner'
    where room_id = p_room_id and user_id = successor;
    update public.rooms set owner_id = successor where id = p_room_id;
  end if;
end;
$$;

create or replace function public.regenerate_room_code(p_room_id uuid)
returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  new_code text;
  attempts int := 0;
begin
  if not exists (select 1 from public.rooms where id = p_room_id and owner_id = auth.uid()) then
    raise exception 'not_room_owner' using errcode = '42501';
  end if;

  loop
    attempts := attempts + 1;
    begin
      update public.rooms set code = public.generate_room_code(), last_active_at = now()
      where id = p_room_id
      returning code into new_code;
      exit;
    exception when unique_violation then
      if attempts >= 5 then raise; end if;
    end;
  end loop;

  return new_code;
end;
$$;

-- Housekeeping: schedule with pg_cron, e.g.
--   select cron.schedule('cleanup-rooms', '0 3 * * *', 'select public.delete_stale_rooms()');
create or replace function public.delete_stale_rooms()
returns int
language plpgsql volatile security definer set search_path = '' as $$
declare
  removed int;
begin
  delete from public.rooms where last_active_at < now() - public.room_ttl();
  get diagnostics removed = row_count;
  delete from public.join_attempts where attempted_at < now() - interval '1 day';
  return removed;
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------

revoke all on public.profiles, public.rooms, public.room_members, public.join_attempts from anon, authenticated;

grant select on public.profiles to authenticated;

grant select, delete on public.rooms to authenticated;

grant select, delete on public.room_members to authenticated;
grant update (is_sharing) on public.room_members to authenticated;

-- Supabase grants EXECUTE to anon/authenticated by default; allow-list instead.
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function
  public.set_profile(text),
  public.create_room(text),
  public.join_room(text),
  public.leave_room(uuid),
  public.regenerate_room_code(uuid),
  public.is_room_member(uuid),
  public.shares_room_with(uuid)
to authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table public.profiles      enable row level security;
alter table public.rooms         enable row level security;
alter table public.room_members  enable row level security;
alter table public.join_attempts enable row level security;

create policy "profiles: read self and roommates" on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.shares_room_with(id));

-- Profile writes go through set_profile().

create policy "rooms: members read" on public.rooms
  for select to authenticated
  using (public.is_room_member(id));

create policy "rooms: owner deletes" on public.rooms
  for delete to authenticated
  using (owner_id = auth.uid());

create policy "room_members: members read" on public.room_members
  for select to authenticated
  using (public.is_room_member(room_id));

create policy "room_members: owner removes others" on public.room_members
  for delete to authenticated
  using (
    user_id <> auth.uid()
    and exists (select 1 from public.rooms r where r.id = room_id and r.owner_id = auth.uid())
  );

create policy "room_members: update own sharing flag" on public.room_members
  for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- join_attempts: RLS on, no policies → no client access.

-- ---------------------------------------------------------------------------
-- Realtime: clients refetch the member list on any change.
-- ---------------------------------------------------------------------------

alter publication supabase_realtime add table public.room_members, public.rooms;
