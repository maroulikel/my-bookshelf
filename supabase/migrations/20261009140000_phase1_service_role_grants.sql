-- Phase 1: privileges for the service_role (the secret key).
-- Used only by local admin scripts (e.g. scripts/import-legacy-books.mjs) and, later,
-- server-side Edge Functions. It bypasses Row Level Security by design, but newer
-- Supabase projects no longer grant it table access automatically.

grant usage on schema public to service_role;
grant select, insert, update, delete on public.profiles, public.members, public.invites, public.books to service_role;
grant execute on function public.is_member(), public.is_admin() to service_role;
