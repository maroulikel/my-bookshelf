// One-off import of Maria's 23 books from legacy/books.json into Supabase.
//
// Usage:  npm run import:legacy
// Needs in .env: VITE_SUPABASE_URL, SUPABASE_SECRET_KEY, ADMIN_EMAIL.
// The admin must have signed in with Google once first, so their account exists.
//
// Safe to run more than once: the profile and membership are upserted, covers are
// uploaded with upsert, and books are upserted on (owner_id, import_key).
import { readFile } from 'node:fs/promises';
import { createClient } from '@supabase/supabase-js';

const { VITE_SUPABASE_URL: url, SUPABASE_SECRET_KEY: secret, ADMIN_EMAIL: adminEmail } = process.env;
if (!url || !secret || !adminEmail) {
  console.error('Missing VITE_SUPABASE_URL, SUPABASE_SECRET_KEY or ADMIN_EMAIL in .env');
  process.exit(1);
}

const supabase = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });

async function findUserByEmail(email) {
  for (let page = 1; ; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const user = data.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
    if (user) return user;
    if (data.users.length < 200) return null;
  }
}

const user = await findUserByEmail(adminEmail);
if (!user) {
  console.error(`No account for ${adminEmail} yet. Open the app, sign in with Google once, then run this again.`);
  process.exit(1);
}
const uid = user.id;
console.log(`Admin: ${adminEmail} (${uid})`);

// 1. Profile + membership
{
  const { error: e1 } = await supabase.from('profiles').upsert({
    id: uid, display_name: 'Maria', shelf_title_el: 'Η βιβλιοθήκη της Μαρίας', shelf_title_en: "Maria's bookshelf", ui_language: 'el', is_admin: true,
  });
  if (e1) throw e1;
  const { error: e2 } = await supabase.from('members').upsert({ user_id: uid }, { onConflict: 'user_id', ignoreDuplicates: true });
  if (e2) throw e2;
  console.log('Profile and membership: ok');
}

// 2. Books + Greek covers
const legacy = JSON.parse(await readFile(new URL('../legacy/books.json', import.meta.url), 'utf8'));
// Spread created_at a second apart in books.json order, so books read in the same season
// keep their original relative order on the shelf.
const base = Date.parse('2026-01-01T00:00:00Z');
let uploaded = 0;
const rows = [];

for (const [i, b] of legacy.entries()) {
  const coverPath = `${uid}/${b.id}.jpg`;
  const file = await readFile(new URL(`../legacy/covers/${b.id}-gr.jpg`, import.meta.url));
  const { error } = await supabase.storage.from('covers').upload(coverPath, file, {
    contentType: 'image/jpeg', upsert: true, cacheControl: '31536000',
  });
  if (error) throw new Error(`Upload failed for ${b.id}: ${error.message}`);
  uploaded++;

  const publisher = (b.notes || '').match(/[Pp]ublisher:\s*([^,.(]+)/)?.[1]?.trim() ?? null;
  rows.push({
    owner_id: uid,
    import_key: b.id,
    title: b.title_gr,
    author: b.author,
    language: 'el',
    publisher,
    isbn: b.isbn_gr ?? null,
    // Same conversion as the Phase 2 migration: 'Historical Fiction' -> 'historical-fiction'.
    categories: [...new Set((b.categories ?? []).map((c) => c.trim().toLowerCase().replace(/\s+/g, '-')))],
    summary: b.description && b.description !== 'TODO' ? b.description : null,
    summary_language: 'en',
    read_season: b.season ?? null,
    read_year: b.year ?? null,
    read_season_label: b.season_label ?? null,
    cover_path: coverPath,
    created_at: new Date(base + i * 1000).toISOString(),
  });
}

const { data, error } = await supabase.from('books').upsert(rows, { onConflict: 'owner_id,import_key' }).select('id');
if (error) throw error;
console.log(`Covers uploaded: ${uploaded}. Books upserted: ${data.length}.`);

const { count } = await supabase.from('books').select('id', { count: 'exact', head: true }).eq('owner_id', uid);
console.log(`Books on ${adminEmail}'s shelf now: ${count}`);
