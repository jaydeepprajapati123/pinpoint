-- Phase 1.5: guest (anonymous) account cleanup.
-- Guests who save their account keep the same user id, so nothing here touches saved accounts.

-- Leaving logic for any user, shared by leave_room() and the cleanup job.
-- Leaving as owner hands the room to the longest-standing member, or deletes it if empty.
create or replace function public._leave_room(p_room_id uuid, p_user_id uuid)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  was_owner boolean;
  successor uuid;
begin
  delete from public.room_members
  where room_id = p_room_id and user_id = p_user_id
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

create or replace function public.leave_room(p_room_id uuid)
returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  perform public._leave_room(p_room_id, auth.uid());
end;
$$;

-- Deletes guests with no sign-in or session activity for p_inactive. Each guest leaves their rooms
-- first, so rooms they own pass to another member instead of being cascade-deleted with them.
-- Schedule with pg_cron, e.g.
--   select cron.schedule('cleanup-guests', '30 3 * * *', 'select public.delete_inactive_guests()');
create or replace function public.delete_inactive_guests(p_inactive interval default interval '30 days')
returns int
language plpgsql volatile security definer set search_path = '' as $$
declare
  guest_id uuid;
  membership record;
  removed int := 0;
begin
  for guest_id in
    select u.id from auth.users u
    where u.is_anonymous
      and coalesce(u.last_sign_in_at, u.created_at) < now() - p_inactive
      and not exists (
        select 1 from auth.sessions s
        where s.user_id = u.id and s.updated_at > now() - p_inactive
      )
  loop
    for membership in select room_id from public.room_members where user_id = guest_id loop
      perform public._leave_room(membership.room_id, guest_id);
    end loop;
    delete from auth.users where id = guest_id;
    removed := removed + 1;
  end loop;
  return removed;
end;
$$;

revoke execute on function public._leave_room(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.delete_inactive_guests(interval) from public, anon, authenticated;
grant execute on function public.leave_room(uuid) to authenticated;
