-- Emoji reactions on pins. You can react to any pin you can see (shared pins, or your own private
-- ones); reactions on shared pins are relayed to the room channel. Reactions belong to a membership
-- and disappear with the pin or when you leave the room.

create table public.pin_reactions (
  pin_id      uuid not null references public.pins (id) on delete cascade,
  room_id     uuid not null,
  user_id     uuid not null default auth.uid(),
  emoji       text not null check (emoji in ('👍', '❤️', '😂', '😮', '👀', '🎉')),
  created_at  timestamptz not null default now(),
  primary key (pin_id, user_id, emoji),
  foreign key (room_id, user_id) references public.room_members (room_id, user_id) on delete cascade
);

create index pin_reactions_room_idx on public.pin_reactions (room_id);

-- room_id always comes from the pin, never from the client.
create or replace function public.pin_reactions_before_insert()
returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  select room_id into new.room_id from public.pins where id = new.pin_id;
  if new.room_id is null then
    raise exception 'pin_not_found' using errcode = 'P0001';
  end if;
  new.created_at := now();
  return new;
end;
$$;

create trigger pin_reactions_before_insert
  before insert on public.pin_reactions
  for each row execute function public.pin_reactions_before_insert();

--   reaction_added / reaction_removed  { pin_id, user_id, emoji }  (shared pins only)
create or replace function public.broadcast_pin_reaction()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r public.pin_reactions := case when tg_op = 'DELETE' then old else new end;
begin
  if exists (select 1 from public.pins where id = r.pin_id and visibility = 'room') then
    perform realtime.send(
      jsonb_build_object('pin_id', r.pin_id, 'user_id', r.user_id, 'emoji', r.emoji),
      case when tg_op = 'DELETE' then 'reaction_removed' else 'reaction_added' end,
      'room:' || r.room_id::text,
      true
    );
  end if;
  return null;
end;
$$;

create trigger pin_reactions_broadcast
  after insert or delete on public.pin_reactions
  for each row execute function public.broadcast_pin_reaction();

revoke all on public.pin_reactions from anon, authenticated;
grant select, delete on public.pin_reactions to authenticated;
grant insert (pin_id, emoji) on public.pin_reactions to authenticated;

alter table public.pin_reactions enable row level security;

-- The pins subquery runs under the pins policy, so it only matches pins the caller may see.
create policy "pin_reactions: read on visible pins" on public.pin_reactions
  for select to authenticated
  using (public.is_room_member(room_id) and exists (select 1 from public.pins p where p.id = pin_id));

create policy "pin_reactions: react to visible pins" on public.pin_reactions
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and public.is_room_member(room_id)
    and exists (select 1 from public.pins p where p.id = pin_id)
  );

create policy "pin_reactions: remove your own" on public.pin_reactions
  for delete to authenticated
  using (user_id = auth.uid());

revoke execute on function public.pin_reactions_before_insert(), public.broadcast_pin_reaction()
from public, anon, authenticated;
