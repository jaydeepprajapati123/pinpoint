-- Room lock: the owner can stop new people joining with the code. Existing members (and anyone
-- re-opening a room they're already in) are unaffected. Pairs with removing a member: lock first,
-- then remove, and they can't come back with the old code.

alter table public.rooms add column if not exists is_locked boolean not null default false;

-- Same as before, plus { "status": "locked" } for newcomers to a locked room.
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

  if target.is_locked and not exists (
    select 1 from public.room_members where room_id = target.id and user_id = uid
  ) then
    return jsonb_build_object('status', 'locked');
  end if;

  insert into public.room_members (room_id, user_id)
  values (target.id, uid)
  on conflict (room_id, user_id) do nothing;

  update public.rooms set last_active_at = now() where id = target.id;

  return jsonb_build_object('status', 'ok', 'room_id', target.id, 'code', target.code);
end;
$$;

create or replace function public.set_room_locked(p_room_id uuid, p_locked boolean)
returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  update public.rooms set is_locked = p_locked
  where id = p_room_id and owner_id = auth.uid();
  if not found then
    raise exception 'not_room_owner' using errcode = '42501';
  end if;
end;
$$;

revoke execute on function public.set_room_locked(uuid, boolean) from public, anon, authenticated;
grant execute on function public.set_room_locked(uuid, boolean) to authenticated;
