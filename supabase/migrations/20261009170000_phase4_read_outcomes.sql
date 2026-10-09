-- Phase 4 follow-up: remember how each reading went (never the photos), so failures can be
-- explained. Still service-role only, like the rest of ai_reads.
alter table public.ai_reads add column outcome text;   -- ok | unreadable | ai_failed
alter table public.ai_reads add column detail text;    -- e.g. which models were busy, Google's finish reason
grant update on public.ai_reads to service_role;

-- Same as before, but returns the new row's id (or null when over the limit), so the function
-- can record the outcome on it.
drop function public.claim_ai_read(uuid);
create function public.claim_ai_read(p_user uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  recent int;
  today  int;
  new_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('ai_reads:' || p_user::text));
  select count(*) filter (where created_at > now() - interval '10 minutes'),
         count(*) filter (where created_at > now() - interval '1 day')
    into recent, today
    from public.ai_reads
   where user_id = p_user and created_at > now() - interval '1 day';
  if recent >= 10 or today >= 40 then
    return null;
  end if;
  insert into public.ai_reads (user_id) values (p_user) returning id into new_id;
  delete from public.ai_reads where user_id = p_user and created_at < now() - interval '7 days';
  return new_id;
end;
$$;
revoke all on function public.claim_ai_read(uuid) from public, anon, authenticated;
grant execute on function public.claim_ai_read(uuid) to service_role;
