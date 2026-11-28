-- Room chat. Members post short text messages; new and deleted messages are relayed to the room's
-- private Realtime channel by a trigger, like pins. Messages belong to a membership: leaving or being
-- removed from a room deletes your messages in it. Each room keeps its newest 500 messages.

create table public.messages (
  id          uuid primary key default gen_random_uuid(),
  room_id     uuid not null,
  user_id     uuid not null default auth.uid(),
  body        text not null check (char_length(btrim(body)) between 1 and 500),
  created_at  timestamptz not null default now(),
  foreign key (room_id, user_id) references public.room_members (room_id, user_id) on delete cascade
);

create index messages_room_created_idx on public.messages (room_id, created_at desc);

create or replace function public.messages_before_insert()
returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Flood guard: 20 messages a minute per member and room.
  if (select count(*) from public.messages
        where room_id = new.room_id and user_id = new.user_id
          and created_at > now() - interval '1 minute') >= 20 then
    raise exception 'too_many_messages' using errcode = 'P0001';
  end if;
  new.body := btrim(new.body);
  new.created_at := now();
  return new;
end;
$$;

create trigger messages_before_insert
  before insert on public.messages
  for each row execute function public.messages_before_insert();

-- Relays to the room channel:
--   message          full row (minus room_id) when posted
--   message_removed  { id } when deleted
create or replace function public.broadcast_message()
returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform realtime.send(to_jsonb(new) - 'room_id', 'message', 'room:' || new.room_id::text, true);
    -- Keep the newest 500 per room.
    delete from public.messages
    where room_id = new.room_id
      and id in (
        select id from public.messages where room_id = new.room_id
        order by created_at desc offset 500
      );
    -- Chatting counts as activity, so the room doesn't expire. Throttled to limit writes.
    update public.rooms set last_active_at = now()
    where id = new.room_id and last_active_at < now() - interval '5 minutes';
  elsif tg_op = 'DELETE' then
    perform realtime.send(jsonb_build_object('id', old.id), 'message_removed', 'room:' || old.room_id::text, true);
  end if;
  return null;
end;
$$;

create trigger messages_broadcast
  after insert or delete on public.messages
  for each row execute function public.broadcast_message();

revoke all on public.messages from anon, authenticated;
grant select, delete on public.messages to authenticated;
-- user_id comes from the session.
grant insert (room_id, body) on public.messages to authenticated;

alter table public.messages enable row level security;

create policy "messages: members read" on public.messages
  for select to authenticated
  using (public.is_room_member(room_id));

create policy "messages: members post as themselves" on public.messages
  for insert to authenticated
  with check (user_id = auth.uid() and public.is_room_member(room_id));

-- Authors delete their own messages; the room owner can remove any (moderation).
create policy "messages: authors and room owner delete" on public.messages
  for delete to authenticated
  using (
    user_id = auth.uid()
    or exists (select 1 from public.rooms r where r.id = room_id and r.owner_id = auth.uid())
  );

revoke execute on function public.messages_before_insert(), public.broadcast_message()
from public, anon, authenticated;
