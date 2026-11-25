-- Phase 6: shared rate limits for the server API routes (/api/directions, /api/stops).
--
-- In-memory limits only work per server instance; on serverless hosts every instance counts on its
-- own. This keeps a fixed-window counter per user and bucket in Postgres instead. The route handler
-- calls consume_rate_limit() with the user's session and compares the returned count with its own
-- limit, so a user calling the function directly can only raise their own counter.

create table public.api_usage (
  user_id       uuid not null,
  bucket        text not null check (bucket ~ '^[a-z_]{1,32}$'),
  window_start  timestamptz not null,
  hits          int not null default 0,
  primary key (user_id, bucket, window_start)
);

-- Counts a hit for the caller in the current window of `p_window_seconds` and returns the total
-- hits in that window (including this one).
create or replace function public.consume_rate_limit(p_bucket text, p_window_seconds int)
returns int
language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  current_window timestamptz;
  total int;
begin
  if uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if p_bucket !~ '^[a-z_]{1,32}$' or p_window_seconds not between 1 and 86400 then
    raise exception 'invalid_rate_limit' using errcode = '22023';
  end if;

  current_window := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);

  insert into public.api_usage (user_id, bucket, window_start, hits)
  values (uid, p_bucket, current_window, 1)
  on conflict (user_id, bucket, window_start) do update set hits = public.api_usage.hits + 1
  returning hits into total;

  -- Occasional housekeeping instead of a cron job: drop windows older than a day.
  if random() < 0.01 then
    delete from public.api_usage where api_usage.window_start < now() - interval '1 day';
  end if;

  return total;
end;
$$;

revoke all on public.api_usage from anon, authenticated;
alter table public.api_usage enable row level security;
-- No policies: clients can't read or write the table; only consume_rate_limit() touches it.

revoke execute on function public.consume_rate_limit(text, int) from public, anon, authenticated;
grant execute on function public.consume_rate_limit(text, int) to authenticated;
