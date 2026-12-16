-- SOS alerts that outlive the app, push notifications, and battery levels of locked phones.
--
-- Until now an SOS and the battery level only lived in Realtime presence, which disappears as soon as a
-- phone locks or the page closes, and only reached people who had the room open. Here:
--   * an SOS is a row that stays until its sender says they're safe, relayed to the room's channel;
--   * phones register an Expo push token, and the database sends a notification to everyone else in the
--     room for an SOS, a chat message or someone arriving at a shared pin;
--   * a phone that shares its position in the background can store its battery level with it.
--
-- Only additions: older versions of the website and the app keep working.

-- Sends HTTP requests after the transaction commits, so a slow push service never slows down a message.
-- Without it everything below still works, but no notifications are sent.
do $$
begin
  create extension if not exists pg_net;
exception when others then
  raise warning 'pg_net is not available, so push notifications will not be sent: %', sqlerrm;
end;
$$;

-- ---------------------------------------------------------------------------
-- Push tokens
-- ---------------------------------------------------------------------------

-- One row per phone. Nobody can read these: whoever has a token can send that phone a notification.
create table public.push_tokens (
  token       text primary key check (token ~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{1,100}\]$'),
  user_id     uuid not null references auth.users (id) on delete cascade,
  updated_at  timestamptz not null default now()
);

create index push_tokens_user_id_idx on public.push_tokens (user_id);

-- Requests sent and not yet checked for phones that no longer exist.
create table public.push_requests (
  request_id  bigint primary key,
  tokens      text[] not null,
  created_at  timestamptz not null default now()
);

-- Registers the caller's phone. A phone that was signed in as someone else moves to the caller.
create or replace function public.register_push_token(p_token text)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  insert into public.push_tokens (token, user_id) values (p_token, uid)
  on conflict (token) do update set user_id = excluded.user_id, updated_at = now();

  -- Enough for anyone's phones; old installs of the app leave tokens behind.
  delete from public.push_tokens
  where token in (
    select token from public.push_tokens where user_id = uid
    order by updated_at desc, token offset 10
  );
end;
$$;

create or replace function public.unregister_push_token(p_token text)
returns void
language sql volatile security definer set search_path = '' as $$
  delete from public.push_tokens where token = p_token and user_id = auth.uid();
$$;

-- ---------------------------------------------------------------------------
-- Sending
-- ---------------------------------------------------------------------------

-- Forgets phones that the push service said are gone (app removed, notifications turned off).
create or replace function public.forget_dead_push_tokens()
returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  -- The answer lists one result per token, in the order they were sent.
  delete from public.push_tokens t
  using public.push_requests q
  join net._http_response a on a.id = q.request_id
  cross join lateral jsonb_array_elements(
    case when a.status_code = 200 then a.content::jsonb -> 'data' else '[]'::jsonb end
  ) with ordinality as r (result, position)
  where t.token = q.tokens[r.position]
    and r.result -> 'details' ->> 'error' = 'DeviceNotRegistered'
    -- Registered again since then.
    and t.updated_at < q.created_at;

  delete from public.push_requests q
  where q.created_at < now() - interval '6 hours'
    or exists (select 1 from net._http_response a where a.id = q.request_id);
end;
$$;

-- Notifies everyone in the room except `p_from`. `p_message` is an Expo push message without `to`.
-- Never fails: a chat message or an SOS must be stored whether or not it can be pushed.
create or replace function public.send_push(p_room_id uuid, p_from uuid, p_message jsonb)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  recipient record;
begin
  if to_regnamespace('net') is null then
    return;
  end if;

  begin
    perform public.forget_dead_push_tokens();
  exception when others then
    raise warning 'Could not check old push requests: %', sqlerrm;
    delete from public.push_requests where created_at < now() - interval '6 hours';
  end;

  -- One request each: the push service refuses a whole request over one bad token.
  for recipient in
    select array_agg(t.token order by t.token) as tokens
    from public.room_members m
    join public.push_tokens t on t.user_id = m.user_id
    where m.room_id = p_room_id and m.user_id <> p_from
    group by m.user_id
  loop
    insert into public.push_requests (request_id, tokens)
    values (
      net.http_post(
        url := 'https://exp.host/--/api/v2/push/send',
        body := jsonb_build_array(p_message || jsonb_build_object('to', to_jsonb(recipient.tokens))),
        headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb,
        timeout_milliseconds := 10000
      ),
      recipient.tokens
    );
  end loop;
exception when others then
  raise warning 'Could not send push notifications: %', sqlerrm;
end;
$$;

-- The parts every notification shares: the room as title, and what tapping it opens.
-- `p_tag` makes a new notification replace the previous one with the same tag.
create or replace function public.push_message(
  p_room_id uuid, p_type text, p_channel text, p_tag text, p_body text
)
returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'title', r.name,
    'body', p_body,
    'sound', 'default',
    'priority', 'high',
    'channelId', p_channel,
    'tag', p_tag,
    'collapseId', p_tag,
    'data', jsonb_build_object('type', p_type, 'roomId', r.id, 'code', r.code)
  )
  from public.rooms r where r.id = p_room_id;
$$;

create or replace function public.display_name_of(p_user_id uuid)
returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select display_name from public.profiles where id = p_user_id), 'Someone');
$$;

-- ---------------------------------------------------------------------------
-- SOS
-- ---------------------------------------------------------------------------

create table public.sos_alerts (
  room_id     uuid not null,
  user_id     uuid not null,
  lat         double precision check (lat between -90 and 90),
  lng         double precision check (lng between -180 and 180),
  accuracy_m  real check (accuracy_m >= 0),
  started_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  -- Set once they're safe. The position is erased then; the row stays to limit repeated notifications.
  ended_at    timestamptz,
  pushed_at   timestamptz,
  primary key (room_id, user_id),
  foreign key (room_id, user_id) references public.room_members (room_id, user_id) on delete cascade,
  check (ended_at is not null or (lat is not null and lng is not null))
);

-- Raises the caller's SOS in a room, or moves it if it's already active.
create or replace function public.send_sos(
  p_room_id uuid, p_lat double precision, p_lng double precision, p_accuracy_m real default null
)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  last record;
  notify boolean;
begin
  if uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if not public.is_room_member(p_room_id) then
    raise exception 'not_room_member' using errcode = '42501';
  end if;

  select ended_at, pushed_at into last from public.sos_alerts
  where room_id = p_room_id and user_id = uid
  for update;
  -- Raising it again and again within a minute doesn't ring everyone's phone each time.
  notify := not found
    or (last.ended_at is not null and coalesce(last.pushed_at < now() - interval '1 minute', true));

  insert into public.sos_alerts as s (room_id, user_id, lat, lng, accuracy_m, pushed_at)
  values (p_room_id, uid, p_lat, p_lng, p_accuracy_m, case when notify then now() end)
  on conflict (room_id, user_id) do update set
    lat        = excluded.lat,
    lng        = excluded.lng,
    accuracy_m = excluded.accuracy_m,
    started_at = case when s.ended_at is null then s.started_at else now() end,
    updated_at = now(),
    ended_at   = null,
    pushed_at  = coalesce(excluded.pushed_at, s.pushed_at);

  update public.rooms set last_active_at = now()
  where id = p_room_id and last_active_at < now() - interval '5 minutes';

  if notify then
    perform public.send_push(p_room_id, uid,
      public.push_message(p_room_id, 'sos', 'sos', 'sos:' || uid::text,
        public.display_name_of(uid) || ' sent an SOS. Tap to see where they are.')
      || '{"interruptionLevel": "time-sensitive"}'::jsonb);
  end if;
end;
$$;

-- Moves the caller's SOS. False when it isn't active any more, so a late update can't bring it back.
create or replace function public.move_sos(
  p_room_id uuid, p_lat double precision, p_lng double precision, p_accuracy_m real default null
)
returns boolean
language plpgsql volatile security definer set search_path = '' as $$
begin
  update public.sos_alerts
  set lat = p_lat, lng = p_lng, accuracy_m = p_accuracy_m, updated_at = now()
  where room_id = p_room_id and user_id = auth.uid() and ended_at is null;
  return found;
end;
$$;

-- "I'm safe".
create or replace function public.end_sos(p_room_id uuid)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  announced boolean;
begin
  update public.sos_alerts
  set ended_at = now(), updated_at = now(), lat = null, lng = null, accuracy_m = null
  where room_id = p_room_id and user_id = uid and ended_at is null
  returning pushed_at >= started_at into announced;

  -- Replaces the SOS on the phones it went to.
  if announced then
    perform public.send_push(p_room_id, uid,
      public.push_message(p_room_id, 'safe', 'arrivals', 'sos:' || uid::text,
        public.display_name_of(uid) || ' is safe. The SOS is over.'));
  end if;
end;
$$;

-- Relays to the room channel:
--   sos_changed  { user_id, lat, lng, accuracy_m, started_at, updated_at } when raised or moved
--   sos_removed  { user_id } when they're safe or left the room
create or replace function public.broadcast_sos()
returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op <> 'DELETE' and new.ended_at is null then
    perform realtime.send(
      to_jsonb(new) - array['room_id', 'ended_at', 'pushed_at'],
      'sos_changed', 'room:' || new.room_id::text, true
    );
  elsif tg_op <> 'INSERT' and old.ended_at is null then
    perform realtime.send(
      jsonb_build_object('user_id', old.user_id), 'sos_removed', 'room:' || old.room_id::text, true
    );
  end if;
  return null;
end;
$$;

create trigger sos_alerts_broadcast
  after insert or update or delete on public.sos_alerts
  for each row execute function public.broadcast_sos();

-- ---------------------------------------------------------------------------
-- Chat
-- ---------------------------------------------------------------------------

create or replace function public.push_chat_message()
returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- One notification per room, showing the latest message.
  perform public.send_push(new.room_id, new.user_id,
    public.push_message(new.room_id, 'chat', 'chat', 'chat:' || new.room_id::text,
      public.display_name_of(new.user_id) || ': '
      || case when char_length(new.body) > 180 then left(new.body, 180) || '…' else new.body end));
  return null;
end;
$$;

create trigger messages_push
  after insert on public.messages
  for each row execute function public.push_chat_message();

-- ---------------------------------------------------------------------------
-- Arrivals
-- ---------------------------------------------------------------------------

-- Who is at which shared pin. Same rules as packages/core/src/geo/geofence.ts: arriving is within 60 m,
-- leaving is beyond 150 m, vague positions say nothing, and what's true at first sight is not news.
create table public.pin_visits (
  room_id    uuid not null,
  user_id    uuid not null,
  pin_id     uuid not null references public.pins (id) on delete cascade,
  is_there   boolean not null,
  pushed_at  timestamptz,
  primary key (user_id, pin_id),
  foreign key (room_id, user_id) references public.room_members (room_id, user_id) on delete cascade
);

create index pin_visits_pin_id_idx on public.pin_visits (pin_id);

create or replace function public.distance_m(
  a_lat double precision, a_lng double precision, b_lat double precision, b_lng double precision
)
returns double precision
language sql immutable set search_path = '' as $$
  select 2 * 6371000 * asin(least(1, sqrt(
    sin(radians(b_lat - a_lat) / 2) ^ 2
    + cos(radians(a_lat)) * cos(radians(b_lat)) * sin(radians(b_lng - a_lng) / 2) ^ 2
  )));
$$;

create or replace function public.track_arrivals()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  pin record;
begin
  if new.accuracy_m > 100 then
    return null;
  end if;

  for pin in
    select p.id, p.title, v.is_there, v.pushed_at,
      public.distance_m(new.lat, new.lng, p.lat, p.lng) as away_m
    from public.pins p
    left join public.pin_visits v on v.pin_id = p.id and v.user_id = new.user_id
    where p.room_id = new.room_id and p.visibility = 'room'
  loop
    if pin.is_there is null then
      insert into public.pin_visits (room_id, user_id, pin_id, is_there)
      values (new.room_id, new.user_id, pin.id, pin.away_m <= 60)
      on conflict (user_id, pin_id) do nothing;
    elsif pin.is_there and pin.away_m > 150 then
      update public.pin_visits set is_there = false where user_id = new.user_id and pin_id = pin.id;
    elsif not pin.is_there and pin.away_m <= 60 then
      -- Going in and out for a while is one arrival.
      if coalesce(pin.pushed_at < now() - interval '10 minutes', true) then
        update public.pin_visits set is_there = true, pushed_at = now()
        where user_id = new.user_id and pin_id = pin.id;
        perform public.send_push(new.room_id, new.user_id,
          public.push_message(new.room_id, 'arrival', 'arrivals', 'arrived:' || new.user_id::text,
            public.display_name_of(new.user_id) || ' arrived at ' || pin.title));
      else
        update public.pin_visits set is_there = true where user_id = new.user_id and pin_id = pin.id;
      end if;
    end if;
  end loop;
  return null;
exception when others then
  -- Sharing a position matters more than announcing an arrival.
  raise warning 'Could not track arrivals: %', sqlerrm;
  return null;
end;
$$;

create trigger member_locations_arrivals
  after insert or update of lat, lng on public.member_locations
  for each row execute function public.track_arrivals();

-- Start over when someone stops sharing, and for pins that move or weren't shared before.
create or replace function public.forget_visits()
returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'pins' then
    delete from public.pin_visits where pin_id = old.id;
  else
    delete from public.pin_visits where room_id = old.room_id and user_id = old.user_id;
  end if;
  return null;
end;
$$;

create trigger member_locations_forget_visits
  after delete on public.member_locations
  for each row execute function public.forget_visits();

create trigger pins_forget_visits
  after update on public.pins
  for each row when (
    (old.lat, old.lng, old.visibility) is distinct from (new.lat, new.lng, new.visibility)
  )
  execute function public.forget_visits();

-- ---------------------------------------------------------------------------
-- Battery
-- ---------------------------------------------------------------------------

-- Stored with the position, so it's relayed with it and deleted when sharing stops.
alter table public.member_locations
  add column battery_pct smallint check (battery_pct between 0 and 100),
  add column is_charging boolean;

-- False when there's no position yet to store it with.
create or replace function public.update_my_battery(p_room_id uuid, p_pct int, p_charging boolean)
returns boolean
language plpgsql volatile security definer set search_path = '' as $$
begin
  update public.member_locations set battery_pct = p_pct, is_charging = p_charging
  where room_id = p_room_id and user_id = auth.uid();
  return found;
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges + RLS
-- ---------------------------------------------------------------------------

revoke all on public.push_tokens, public.push_requests, public.sos_alerts, public.pin_visits
from anon, authenticated;
grant select (room_id, user_id, lat, lng, accuracy_m, started_at, updated_at)
on public.sos_alerts to authenticated;

alter table public.push_tokens enable row level security;
alter table public.push_requests enable row level security;
alter table public.pin_visits enable row level security;
alter table public.sos_alerts enable row level security;
-- Only sos_alerts gets a policy: clients can't read the others at all.

-- Someone whose phone died can't say they're safe, so an SOS without news fades after a day.
create policy "sos_alerts: members read active ones" on public.sos_alerts
  for select to authenticated
  using (
    public.is_room_member(room_id)
    and ended_at is null
    and updated_at > now() - interval '24 hours'
  );

revoke execute on function
  public.register_push_token(text),
  public.unregister_push_token(text),
  public.forget_dead_push_tokens(),
  public.send_push(uuid, uuid, jsonb),
  public.push_message(uuid, text, text, text, text),
  public.display_name_of(uuid),
  public.send_sos(uuid, double precision, double precision, real),
  public.move_sos(uuid, double precision, double precision, real),
  public.end_sos(uuid),
  public.broadcast_sos(),
  public.push_chat_message(),
  public.distance_m(double precision, double precision, double precision, double precision),
  public.track_arrivals(),
  public.forget_visits(),
  public.update_my_battery(uuid, int, boolean)
from public, anon, authenticated;

grant execute on function
  public.register_push_token(text),
  public.unregister_push_token(text),
  public.send_sos(uuid, double precision, double precision, real),
  public.move_sos(uuid, double precision, double precision, real),
  public.end_sos(uuid),
  public.update_my_battery(uuid, int, boolean)
to authenticated;
