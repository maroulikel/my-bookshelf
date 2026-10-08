-- Phase 1: explicit table privileges for signed-in users.
-- Newer Supabase projects don't grant table access to the API roles automatically, so
-- grant exactly what the app needs. Row Level Security (previous migration) still decides
-- which rows each person can see or change; non-members get nothing.
-- The anon role (not signed in) gets no privileges at all.

grant usage on schema public to authenticated;

grant select on public.profiles to authenticated;
grant update (display_name, shelf_title, ui_language) on public.profiles to authenticated;

grant select, insert, delete on public.members to authenticated;   -- insert/delete: admins only (RLS)

grant select, insert, update, delete on public.invites to authenticated;  -- admins only (RLS)

grant select, insert, update, delete on public.books to authenticated;    -- own books only (RLS)
