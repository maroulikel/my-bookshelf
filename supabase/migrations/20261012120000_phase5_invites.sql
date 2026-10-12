-- Phase 5: invites, joining, first-time welcome, and member management.
--
-- Only admins can create, see or revoke invites and manage members; everything goes through
-- SECURITY DEFINER functions that check is_admin() themselves, so hiding buttons in the app is
-- not the protection. Joining with an invite happens in one transaction that locks the invite.

-- ---------------------------------------------------------------------------
-- 1. Invites: long URL-safe tokens, a note for the admin, revoking
-- ---------------------------------------------------------------------------

-- 32 random bytes as URL-safe base64 (43 characters, no padding).
create function public.new_invite_token() returns text
language sql volatile set search_path = '' as $$
  select translate(rtrim(encode(extensions.gen_random_bytes(32), 'base64'), '='), '+/', '-_');
$$;
revoke all on function public.new_invite_token() from public, anon, authenticated;

alter table public.invites alter column token set default public.new_invite_token();
alter table public.invites add column note text check (char_length(note) <= 80);
alter table public.invites add column revoked_at timestamptz;

-- Invites are created and revoked only through the functions below.
revoke insert, update, delete on public.invites from authenticated;

-- Create an invite (admins only, at most 20 pending). Returns the token and when it expires.
create function public.create_invite(p_note text default null)
returns table (token text, expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  pending int;
begin
  if not public.is_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('invites:' || auth.uid()::text));
  select count(*) into pending from public.invites i
   where i.used_at is null and i.revoked_at is null and i.expires_at > now();
  if pending >= 20 then
    raise exception 'too many pending invites' using errcode = 'P0001', hint = 'too_many_pending';
  end if;
  return query
    insert into public.invites (created_by, note)
    values (auth.uid(), nullif(trim(p_note), ''))
    returning invites.token, invites.expires_at;
end;
$$;

-- Revoke a pending invite (admins only).
create function public.revoke_invite(p_token text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.invites set revoked_at = now()
   where token = p_token and used_at is null and revoked_at is null;
  return found;
end;
$$;

-- What the invite page may know about a link, without signing in: who sent it and whether it
-- still works. Nothing else about invites is readable without being an admin.
--   status: 'valid' | 'used' | 'expired' | 'revoked' | 'unknown'
create function public.invite_info(p_token text)
returns table (status text, inviter text)
language sql stable security definer set search_path = '' as $$
  select
    case
      when i.token is null then 'unknown'
      when i.revoked_at is not null then 'revoked'
      when i.used_at is not null then 'used'
      when i.expires_at <= now() then 'expired'
      else 'valid'
    end,
    p.display_name
  from (select 1) one
  left join public.invites i on i.token = p_token
  left join public.profiles p on p.id = i.created_by;
$$;

-- The admin's name, for the "invite only" page ("Ask Maria for one").
create function public.admin_name() returns text
language sql stable security definer set search_path = '' as $$
  select p.display_name
  from public.profiles p join public.members m on m.user_id = p.id
  where p.is_admin
  order by m.joined_at
  limit 1;
$$;

-- ---------------------------------------------------------------------------
-- 2. Joining: one transaction, the invite row locked, never used twice
-- ---------------------------------------------------------------------------

-- Set when the new member finishes the welcome screen. Existing members are done already.
alter table public.profiles add column onboarded_at timestamptz;
update public.profiles set onboarded_at = created_at where onboarded_at is null;
grant update (onboarded_at) on public.profiles to authenticated;

-- Join with an invite. Returns 'joined' | 'already_member' | 'used' | 'expired' | 'revoked' |
-- 'unknown'. An existing member is let in without using the invite up.
create function public.redeem_invite(p_token text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  inv public.invites;
  meta jsonb;
  first_name text;
begin
  if me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if public.is_member() then
    return 'already_member';
  end if;

  -- Lock the invite: a second person redeeming at the same moment waits here, then sees it used.
  select * into inv from public.invites where token = p_token for update;
  if not found then return 'unknown'; end if;
  if inv.revoked_at is not null then return 'revoked'; end if;
  if inv.used_at is not null then return 'used'; end if;
  if inv.expires_at <= now() then return 'expired'; end if;

  insert into public.members (user_id) values (me);
  update public.invites set used_by = me, used_at = now() where token = p_token;

  -- A starting profile from the Google name; the welcome screen lets them change it.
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

-- ---------------------------------------------------------------------------
-- 3. Members: list (admins), and removed members' books hidden from everyone
-- ---------------------------------------------------------------------------

create function public.list_members()
returns table (user_id uuid, display_name text, email text, joined_at timestamptz, books bigint, is_admin boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return query
    select m.user_id, p.display_name, u.email::text, m.joined_at,
           (select count(*) from public.books b where b.owner_id = m.user_id), coalesce(p.is_admin, false)
    from public.members m
    join auth.users u on u.id = m.user_id
    left join public.profiles p on p.id = m.user_id
    order by m.joined_at;
end;
$$;

-- Is this account a member? (For policies: a removed member's books and photos stay in the
-- database, so they can be restored, but nobody sees them.)
create function public.is_member_id(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members m where m.user_id = p_user);
$$;

drop policy "members read books" on public.books;
create policy "members read members' books" on public.books
  for select to authenticated using (public.is_member() and public.is_member_id(owner_id));

drop policy "members read covers" on storage.objects;
-- Photos live under {owner id}/...; a folder name that isn't an id never matches (no cast error).
create policy "members read members' covers" on storage.objects
  for select to authenticated
  using (bucket_id = 'covers' and public.is_member()
         and (storage.foldername(name))[1] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
         and public.is_member_id(((storage.foldername(name))[1])::uuid));

-- Members are added only by redeem_invite and removed only by the remove-member Edge Function
-- (service role), which checks the caller is an admin and not removing themselves.
drop policy "admins manage members" on public.members;
revoke insert, delete on public.members from authenticated;

-- ---------------------------------------------------------------------------
-- Who may call what
-- ---------------------------------------------------------------------------

revoke all on function public.create_invite(text) from public, anon;
revoke all on function public.revoke_invite(text) from public, anon;
revoke all on function public.redeem_invite(text) from public, anon;
revoke all on function public.list_members() from public, anon;
revoke all on function public.is_member_id(uuid) from public, anon;
revoke all on function public.admin_name() from public, anon;
revoke all on function public.invite_info(text) from public;

grant execute on function public.create_invite(text) to authenticated;   -- admins only (checked inside)
grant execute on function public.revoke_invite(text) to authenticated;   -- admins only (checked inside)
grant execute on function public.list_members() to authenticated;        -- admins only (checked inside)
grant execute on function public.redeem_invite(text) to authenticated;
grant execute on function public.is_member_id(uuid) to authenticated;
grant execute on function public.admin_name() to authenticated;
grant execute on function public.invite_info(text) to anon, authenticated;
grant execute on function public.is_admin() to service_role;
grant select, insert, update, delete on public.invites to service_role;
