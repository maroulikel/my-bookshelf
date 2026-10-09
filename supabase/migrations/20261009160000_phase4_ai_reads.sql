-- Phase 4: rate limit for reading book photos with AI (the read-book Edge Function).
-- One row per attempt. Only the Edge Function (service role) touches this table; members can't
-- read or write it, so the limit can't be reset from the browser.

create table public.ai_reads (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index ai_reads_user_time on public.ai_reads (user_id, created_at desc);

alter table public.ai_reads enable row level security;
-- No policies on purpose: nobody but the service role gets in.
revoke all on public.ai_reads from anon, authenticated;
grant select, insert, delete on public.ai_reads to service_role;

-- Records an attempt if the user is under the limits and returns true; otherwise records
-- nothing and returns false. Limits: 10 in 10 minutes and 40 in a day, per person.
-- Locks per user so two quick requests can't both slip under the limit.
create function public.claim_ai_read(p_user uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  recent int;
  today  int;
begin
  perform pg_advisory_xact_lock(hashtext('ai_reads:' || p_user::text));
  select count(*) filter (where created_at > now() - interval '10 minutes'),
         count(*) filter (where created_at > now() - interval '1 day')
    into recent, today
    from public.ai_reads
   where user_id = p_user and created_at > now() - interval '1 day';
  if recent >= 10 or today >= 40 then
    return false;
  end if;
  insert into public.ai_reads (user_id) values (p_user);
  -- Keep the table small: anything older than a week is no longer needed.
  delete from public.ai_reads where user_id = p_user and created_at < now() - interval '7 days';
  return true;
end;
$$;
revoke all on function public.claim_ai_read(uuid) from public, anon, authenticated;
grant execute on function public.claim_ai_read(uuid) to service_role;
