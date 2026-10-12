-- One invite link per member: always the same, never expires, works for as many friends as they
-- send it to. A link stops working only if the person who shared it is no longer a member.
-- Links made before this keep working (also without expiry).

alter table public.invites alter column expires_at drop not null;
alter table public.invites alter column expires_at drop default;
update public.invites set expires_at = null;

drop function public.create_invite(text);

-- Your invite link's token: the one you already have, or a new one the first time.
create function public.my_invite() returns text
language plpgsql security definer set search_path = '' as $$
declare
  t text;
begin
  if not public.is_member() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('invites:' || auth.uid()::text));
  select i.token into t from public.invites i where i.created_by = auth.uid() order by i.created_at limit 1;
  if t is null then
    insert into public.invites (created_by) values (auth.uid()) returning token into t;
  end if;
  return t;
end;
$$;
revoke all on function public.my_invite() from public, anon;
grant execute on function public.my_invite() to authenticated;

-- What the invite page may know without signing in: does the link work, and who shared it.
--   status: 'valid' | 'unknown'
create or replace function public.invite_info(p_token text)
returns table (status text, inviter text)
language sql stable security definer set search_path = '' as $$
  select
    case when i.token is not null and public.is_member_id(i.created_by) then 'valid' else 'unknown' end,
    case when i.token is not null and public.is_member_id(i.created_by) then p.display_name end
  from (select 1) one
  left join public.invites i on i.token = p_token
  left join public.profiles p on p.id = i.created_by;
$$;

-- Join with a link. Returns 'joined' | 'already_member' | 'unknown'. The link isn't used up.
create or replace function public.redeem_invite(p_token text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  inviter uuid;
  meta jsonb;
  first_name text;
begin
  if me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if public.is_member() then
    return 'already_member';
  end if;

  select i.created_by into inviter from public.invites i where i.token = p_token;
  if inviter is null or not public.is_member_id(inviter) then
    return 'unknown';
  end if;

  insert into public.members (user_id) values (me) on conflict do nothing;

  -- A starting profile from the Google name; the welcome screen asks for name and gender.
  -- Someone removed earlier and invited again keeps their old profile.
  select raw_user_meta_data into meta from auth.users where id = me;
  first_name := split_part(coalesce(meta->>'full_name', meta->>'name', ''), ' ', 1);
  if first_name = '' then first_name := split_part(coalesce((select email from auth.users where id = me), 'φίλος'), '@', 1); end if;
  insert into public.profiles (id, display_name, shelf_title_el, shelf_title_en)
  values (me, first_name, 'Η βιβλιοθήκη μου', first_name || '''s bookshelf')
  on conflict (id) do nothing;

  return 'joined';
end;
$$;
