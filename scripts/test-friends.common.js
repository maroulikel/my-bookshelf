// Shared bits for seed-test-friends.js and remove-test-friends.js (dev only).
import { createClient } from '@supabase/supabase-js';

process.loadEnvFile('.env');
const { VITE_SUPABASE_URL: url, SUPABASE_SECRET_KEY: secret } = process.env;
if (!url || !secret) {
  console.error('Missing VITE_SUPABASE_URL or SUPABASE_SECRET_KEY in .env');
  process.exit(1);
}

export const supabase = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
export const projectRef = new URL(url).hostname.split('.')[0];

// The fake members. ".test" addresses can never receive mail, and these accounts have no
// password, so nobody can sign in as them.
export const TEST_FRIENDS = [
  {
    email: 'test-friend-a@bookshelf.test',
    display_name: 'Test Friend A',
    shelf_title_en: "Test Friend A's bookshelf",
    shelf_title_el: 'Η βιβλιοθήκη του Test Friend A',
    ui_language: 'en',
    // Reuses covers (copied) and details of these books from the admin's shelf, read at other times.
    books: [
      { from: 'the-island', season: 'summer', year: 2025 },
      { from: 'three-body-problem', season: 'winter', year: 2026, label: 'Winter 2026–27' },
      { from: 'before-coffee-gets-cold', season: 'spring', year: 2026 },
      { from: 'paris-good-idea', season: null, year: 2024 },
    ],
  },
  {
    email: 'test-friend-b@bookshelf.test',
    display_name: 'Test Friend B',
    shelf_title_en: "Test Friend B's bookshelf",
    shelf_title_el: 'Η βιβλιοθήκη του Test Friend B',
    ui_language: 'el',
    books: [
      { from: 'handmaids-tale', season: 'autumn', year: 2025 },
      { from: 'woman-in-the-library', season: 'summer', year: 2026 },
      { from: 'dark-forest', season: 'winter', year: 2025 },
    ],
  },
];

export async function findUser(email) {
  for (let page = 1; ; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const user = data.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
    if (user) return user;
    if (data.users.length < 200) return null;
  }
}

// Every script run against the real project needs an explicit --yes.
export function requireConfirmation(action) {
  if (process.argv.includes('--yes')) return;
  console.log(`This will ${action} in Supabase project "${projectRef}":`);
  for (const f of TEST_FRIENDS) console.log(`  - ${f.display_name} <${f.email}> (${f.books.length} books)`);
  console.log('\nNothing was changed. Run again with --yes to go ahead.');
  process.exit(0);
}
