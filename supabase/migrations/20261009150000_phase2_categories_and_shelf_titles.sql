-- Phase 2: fixed category keys + shelf titles in both languages.

-- ---------------------------------------------------------------------------
-- 1. Categories become fixed keys (e.g. 'historical-fiction'), translated in the app.
--    The allowed list lives here (enforced) and in src/i18n/categories.js (labels).
--    Keep both in sync. Phase 4's AI may only pick from this list.
-- ---------------------------------------------------------------------------

create function public.allowed_categories() returns text[]
language sql immutable set search_path = '' as $$
  select array[
    'biography', 'classics', 'coming-of-age', 'contemporary-fiction', 'crime', 'dystopian',
    'family-drama', 'family-saga', 'fantasy', 'greek-literature', 'historical-fiction',
    'literary-fiction', 'magical-realism', 'mystery', 'non-fiction', 'philosophical-fiction',
    'poetry', 'psychological', 'rom-com', 'romance', 'science-fiction', 'self-help',
    'short-stories', 'thriller', 'young-adult'
  ]::text[];
$$;
grant execute on function public.allowed_categories() to authenticated, service_role;

-- Convert the existing free-text categories: 'Historical Fiction' -> 'historical-fiction',
-- 'Coming-of-Age' -> 'coming-of-age', 'Rom-Com' -> 'rom-com', etc.
update public.books
set categories = coalesce((
  select array_agg(distinct regexp_replace(lower(trim(c)), '\s+', '-', 'g'))
  from unnest(categories) as c
), '{}');

-- From now on only allowed keys can be stored. (Fails loudly if a conversion above missed one.)
alter table public.books
  add constraint books_categories_allowed check (categories <@ public.allowed_categories());

-- ---------------------------------------------------------------------------
-- 2. Shelf titles in both languages. Greek needs the genitive ("Η βιβλιοθήκη της Μαρίας"),
--    which can't be generated from the name, so each member has both titles.
-- ---------------------------------------------------------------------------

alter table public.profiles add column shelf_title_el text;
alter table public.profiles add column shelf_title_en text;

update public.profiles set shelf_title_en = shelf_title, shelf_title_el = shelf_title;
update public.profiles
set shelf_title_el = 'Η βιβλιοθήκη της Μαρίας', shelf_title_en = 'Maria''s bookshelf'
where display_name = 'Maria' and is_admin;

alter table public.profiles alter column shelf_title_el set not null;
alter table public.profiles alter column shelf_title_en set not null;
alter table public.profiles drop column shelf_title;

-- Members may edit their own name, both shelf titles and language (never is_admin).
grant update (display_name, shelf_title_el, shelf_title_en, ui_language) on public.profiles to authenticated;
