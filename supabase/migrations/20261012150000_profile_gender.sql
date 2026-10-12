-- Gender, only for Greek grammar: "Η βιβλιοθήκη της Μαρίας" / "του Γιώργου".
-- 'f' or 'm'; empty for members who haven't chosen yet.
alter table public.profiles add column gender text check (gender in ('f', 'm'));
grant update (gender) on public.profiles to authenticated;
