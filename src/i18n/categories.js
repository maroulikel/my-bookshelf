// The fixed list of category keys. Keep in sync with public.allowed_categories() in
// supabase/migrations/20261009150000_phase2_categories_and_shelf_titles.sql.
// Labels live in el.json / en.json under "categories".
export const CATEGORY_KEYS = [
  'biography', 'classics', 'coming-of-age', 'contemporary-fiction', 'crime', 'dystopian',
  'family-drama', 'family-saga', 'fantasy', 'greek-literature', 'historical-fiction',
  'literary-fiction', 'magical-realism', 'mystery', 'non-fiction', 'philosophical-fiction',
  'poetry', 'psychological', 'rom-com', 'romance', 'science-fiction', 'self-help',
  'short-stories', 'thriller', 'young-adult',
];

export const categoryLabel = (t, key) => t(`categories.${key}`);
