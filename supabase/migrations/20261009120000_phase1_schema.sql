-- Phase 1: profiles, members, invites, books + Row Level Security.
-- Membership is the security boundary: only rows in public.members can read anything.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text not null,
  shelf_title  text not null,
  ui_language  text not null default 'el' check (ui_language in ('el', 'en')),
  is_admin     boolean not null default false,
  created_at   timestamptz not null default now()
);

-- Who is allowed in. A signed-in Google account without a row here is not a member.
create table public.members (
  user_id   uuid primary key references auth.users (id) on delete cascade,
  joined_at timestamptz not null default now()
);

-- Invite links (UI comes in Phase 5).
create table public.invites (
  token      text primary key default encode(extensions.gen_random_bytes(24), 'hex'),
  created_by uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days',
  used_by    uuid references auth.users (id) on delete set null,
  used_at    timestamptz
);

create table public.books (
  id                uuid primary key default gen_random_uuid(),
  owner_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title             text not null,
  author            text,
  language          text,              -- language of this edition, e.g. 'el'
  publisher         text,
  isbn              text,
  categories        text[] not null default '{}',
  summary           text,              -- back-cover text
  summary_language  text,
  read_season       text check (read_season in ('spring', 'summer', 'autumn', 'winter')),
  read_year         integer check (read_year between 1900 and 2200),
  read_season_label text,              -- e.g. 'Winter 2024–25' for a winter spanning two years
  cover_path        text,              -- path in the private 'covers' bucket
  back_path         text,
  import_key        text,              -- set only for books imported from the legacy books.json
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  -- Lets the one-off import run twice without creating duplicates.
  constraint books_owner_import_key unique (owner_id, import_key)
);

create index books_owner_idx on public.books (owner_id);

create function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger books_touch_updated_at
before update on public.books
for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Membership helpers. SECURITY DEFINER so policies can check membership without
-- tripping over the RLS on public.members itself.
-- ---------------------------------------------------------------------------

create function public.is_member() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members m where m.user_id = auth.uid());
$$;

create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.members m
    join public.profiles p on p.id = m.user_id
    where m.user_id = auth.uid() and p.is_admin
  );
$$;

revoke all on function public.is_member() from public;
revoke all on function public.is_admin() from public;
grant execute on function public.is_member() to authenticated;
grant execute on function public.is_admin() to authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.members  enable row level security;
alter table public.invites  enable row level security;
alter table public.books    enable row level security;

-- Nothing is readable without signing in.
revoke all on public.profiles, public.members, public.invites, public.books from anon;

-- profiles: members can read everyone's profile; you can edit only your own name,
-- shelf title and language (never is_admin). Profiles are created by an admin/script for now.
create policy "members read profiles" on public.profiles
  for select to authenticated using (public.is_member());
create policy "members update own profile" on public.profiles
  for update to authenticated
  using (id = auth.uid() and public.is_member())
  with check (id = auth.uid() and public.is_member());
revoke insert, update, delete on public.profiles from authenticated;
grant update (display_name, shelf_title, ui_language) on public.profiles to authenticated;

-- members: you can see your own row; members can see the member list. Only admins add/remove.
create policy "read own membership or members list" on public.members
  for select to authenticated using (user_id = auth.uid() or public.is_member());
create policy "admins manage members" on public.members
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- invites: admins only.
create policy "admins manage invites" on public.invites
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- books: members read all shelves; you write only your own books.
create policy "members read books" on public.books
  for select to authenticated using (public.is_member());
create policy "members add own books" on public.books
  for insert to authenticated with check (owner_id = auth.uid() and public.is_member());
create policy "owners update own books" on public.books
  for update to authenticated
  using (owner_id = auth.uid() and public.is_member())
  with check (owner_id = auth.uid() and public.is_member());
create policy "owners delete own books" on public.books
  for delete to authenticated using (owner_id = auth.uid() and public.is_member());

-- ---------------------------------------------------------------------------
-- Storage: private 'covers' bucket. Members read; each user writes only in {user_id}/...
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public)
values ('covers', 'covers', false)
on conflict (id) do update set public = false;

create policy "members read covers" on storage.objects
  for select to authenticated
  using (bucket_id = 'covers' and public.is_member());
create policy "members upload to own folder" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'covers' and public.is_member()
              and (storage.foldername(name))[1] = auth.uid()::text);
create policy "members update own folder" on storage.objects
  for update to authenticated
  using (bucket_id = 'covers' and public.is_member()
         and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'covers' and public.is_member()
              and (storage.foldername(name))[1] = auth.uid()::text);
create policy "members delete own folder" on storage.objects
  for delete to authenticated
  using (bucket_id = 'covers' and public.is_member()
         and (storage.foldername(name))[1] = auth.uid()::text);
