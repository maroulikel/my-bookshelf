-- Any member can invite friends (no admin needed). Each member sees and revokes only their own
-- invites, with at most 20 pending each. Managing members (the list, removing someone) stays
-- admin-only.

-- Create an invite (any member, at most 20 of their own pending). Returns the token and expiry.
create or replace function public.create_invite(p_note text default null)
returns table (token text, expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  pending int;
begin
  if not public.is_member() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('invites:' || auth.uid()::text));
  select count(*) into pending from public.invites i
   where i.created_by = auth.uid() and i.used_at is null and i.revoked_at is null and i.expires_at > now();
  if pending >= 20 then
    raise exception 'too many pending invites' using errcode = 'P0001', hint = 'too_many_pending';
  end if;
  return query
    insert into public.invites (created_by, note)
    values (auth.uid(), nullif(trim(p_note), ''))
    returning invites.token, invites.expires_at;
end;
$$;

-- Revoke one of your own pending invites.
create or replace function public.revoke_invite(p_token text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_member() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.invites set revoked_at = now()
   where token = p_token and created_by = auth.uid() and used_at is null and revoked_at is null;
  return found;
end;
$$;

-- Everyone (admins too) reads only the invites they made.
drop policy "admins manage invites" on public.invites;
create policy "members read their own invites" on public.invites
  for select to authenticated using (public.is_member() and created_by = (select auth.uid()));

-- The "invite only" page no longer names the admin (anyone in can invite).
drop function public.admin_name();
