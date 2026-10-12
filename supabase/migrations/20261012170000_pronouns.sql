-- Pronouns instead of gender: 'she' (αυτή), 'he' (αυτός) or 'they' (ουδέτερες). Used for the
-- Greek shelf title: "της Μαρίας", "του Γιώργου", or "Η βιβλιοθήκη: Άλεξ" without an article.
alter table public.profiles drop constraint profiles_gender_check;
alter table public.profiles rename column gender to pronouns;
update public.profiles set pronouns = case pronouns when 'f' then 'she' when 'm' then 'he' else pronouns end;
alter table public.profiles add constraint profiles_pronouns_check check (pronouns in ('she', 'he', 'they'));
