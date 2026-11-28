-- Pin polls: "where shall we eat?" A member picks 2–6 shared pins as options; everyone gets one vote,
-- which they can change until the poll is closed. Any change is announced on the room channel as
-- poll_changed { poll_id } and clients reload the room's polls (they're small).

create table public.polls (
  id          uuid primary key default gen_random_uuid(),
  room_id     uuid not null,
  owner_id    uuid not null default auth.uid(),
  question    text not null check (char_length(btrim(question)) between 1 and 120),
  pin_ids     uuid[] not null check (cardinality(pin_ids) between 2 and 6),
  is_closed   boolean not null default false,
  created_at  timestamptz not null default now(),
  foreign key (room_id, owner_id) references public.room_members (room_id, user_id) on delete cascade
);

create index polls_room_idx on public.polls (room_id, created_at desc);

create table public.poll_votes (
  poll_id     uuid not null references public.polls (id) on delete cascade,
  room_id     uuid not null,
  user_id     uuid not null default auth.uid(),
  pin_id      uuid not null,
  voted_at    timestamptz not null default now(),
  primary key (poll_id, user_id),
  foreign key (room_id, user_id) references public.room_members (room_id, user_id) on delete cascade
);

-- Options must be distinct, shared pins in the same room. Max 20 open polls per room.
create or replace function public.polls_before_insert()
returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.question := btrim(new.question);
  new.is_closed := false;
  new.created_at := now();
  if (select count(distinct x) from unnest(new.pin_ids) x) <> cardinality(new.pin_ids) then
    raise exception 'poll_duplicate_options' using errcode = 'P0001';
  end if;
  if (select count(*) from public.pins
        where id = any (new.pin_ids) and room_id = new.room_id and visibility = 'room')
     <> cardinality(new.pin_ids) then
    raise exception 'poll_bad_options' using errcode = 'P0001';
  end if;
  if (select count(*) from public.polls where room_id = new.room_id and not is_closed) >= 20 then
    raise exception 'too_many_polls' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger polls_before_insert
  before insert on public.polls
  for each row execute function public.polls_before_insert();

-- A vote must be for one of the poll's options while it's open; room_id comes from the poll.
create or replace function public.poll_votes_before_write()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  p public.polls;
begin
  select * into p from public.polls where id = new.poll_id;
  if p.id is null then
    raise exception 'poll_not_found' using errcode = 'P0001';
  end if;
  if p.is_closed then
    raise exception 'poll_closed' using errcode = 'P0001';
  end if;
  if not (new.pin_id = any (p.pin_ids)) then
    raise exception 'poll_bad_option' using errcode = 'P0001';
  end if;
  new.room_id := p.room_id;
  new.voted_at := now();
  return new;
end;
$$;

create trigger poll_votes_before_write
  before insert or update on public.poll_votes
  for each row execute function public.poll_votes_before_write();

create or replace function public.broadcast_poll_change()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  -- Shared by polls and poll_votes, so read the row as JSON: a vote has poll_id, a poll has id.
  r jsonb;
  rid uuid;
  pid uuid;
begin
  if tg_op = 'DELETE' then r := to_jsonb(old); else r := to_jsonb(new); end if;
  rid := (r ->> 'room_id')::uuid;
  pid := coalesce(r ->> 'poll_id', r ->> 'id')::uuid;
  perform realtime.send(jsonb_build_object('poll_id', pid), 'poll_changed', 'room:' || rid::text, true);
  if tg_table_name = 'polls' and tg_op = 'INSERT' then
    update public.rooms set last_active_at = now()
    where id = rid and last_active_at < now() - interval '5 minutes';
  end if;
  return null;
end;
$$;

create trigger polls_broadcast
  after insert or update or delete on public.polls
  for each row execute function public.broadcast_poll_change();

create trigger poll_votes_broadcast
  after insert or update or delete on public.poll_votes
  for each row execute function public.broadcast_poll_change();

-- Closing (or reopening) is for the poll's creator or the room owner.
create or replace function public.set_poll_closed(p_poll_id uuid, p_closed boolean)
returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  update public.polls p set is_closed = p_closed
  where p.id = p_poll_id
    and public.is_room_member(p.room_id)
    and (p.owner_id = auth.uid()
         or exists (select 1 from public.rooms r where r.id = p.room_id and r.owner_id = auth.uid()));
  if not found then
    raise exception 'not_poll_owner' using errcode = '42501';
  end if;
end;
$$;

revoke all on public.polls, public.poll_votes from anon, authenticated;
grant select, delete on public.polls to authenticated;
grant insert (room_id, question, pin_ids) on public.polls to authenticated;
grant select, delete on public.poll_votes to authenticated;
grant insert (poll_id, pin_id) on public.poll_votes to authenticated;
grant update (pin_id) on public.poll_votes to authenticated;

alter table public.polls enable row level security;
alter table public.poll_votes enable row level security;

create policy "polls: members read" on public.polls
  for select to authenticated using (public.is_room_member(room_id));
create policy "polls: members create as themselves" on public.polls
  for insert to authenticated with check (owner_id = auth.uid() and public.is_room_member(room_id));
create policy "polls: creator and room owner delete" on public.polls
  for delete to authenticated
  using (
    owner_id = auth.uid()
    or exists (select 1 from public.rooms r where r.id = room_id and r.owner_id = auth.uid())
  );

create policy "poll_votes: members read" on public.poll_votes
  for select to authenticated using (public.is_room_member(room_id));
create policy "poll_votes: vote as yourself" on public.poll_votes
  for insert to authenticated
  with check (user_id = auth.uid() and public.is_room_member(room_id));
create policy "poll_votes: change your vote" on public.poll_votes
  for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "poll_votes: withdraw your vote" on public.poll_votes
  for delete to authenticated using (user_id = auth.uid());

revoke execute on function
  public.polls_before_insert(),
  public.poll_votes_before_write(),
  public.broadcast_poll_change(),
  public.set_poll_closed(uuid, boolean)
from public, anon, authenticated;
grant execute on function public.set_poll_closed(uuid, boolean) to authenticated;
