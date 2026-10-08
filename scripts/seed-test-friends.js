// DEV ONLY: creates 2 fake members with a few books each, to try out the Friends tab.
// Usage:  npm run seed:test-friends -- --yes      (without --yes it only shows what it would do)
// Safe to run more than once. Remove everything again with: npm run remove:test-friends -- --yes
import { supabase, TEST_FRIENDS, findUser, requireConfirmation } from './test-friends.common.js';

requireConfirmation('create (or refresh) these test members');

// The source books (titles, authors, categories, covers) come from the existing shelf.
const keys = TEST_FRIENDS.flatMap((f) => f.books.map((b) => b.from));
const { data: sources, error: srcErr } = await supabase.from('books')
  .select('import_key, title, author, language, categories, cover_path').in('import_key', keys);
if (srcErr) throw srcErr;
const byKey = new Map(sources.map((s) => [s.import_key, s]));

for (const friend of TEST_FRIENDS) {
  // 1. Account (no password: can't be signed into)
  let user = await findUser(friend.email);
  if (!user) {
    const { data, error } = await supabase.auth.admin.createUser({
      email: friend.email, email_confirm: true, user_metadata: { full_name: friend.display_name, test_friend: true },
    });
    if (error) throw error;
    user = data.user;
  }
  const uid = user.id;

  // 2. Profile + membership
  const { error: pErr } = await supabase.from('profiles').upsert({
    id: uid, display_name: friend.display_name, shelf_title_en: friend.shelf_title_en,
    shelf_title_el: friend.shelf_title_el, ui_language: friend.ui_language, is_admin: false,
  });
  if (pErr) throw pErr;
  const { error: mErr } = await supabase.from('members').upsert({ user_id: uid }, { onConflict: 'user_id', ignoreDuplicates: true });
  if (mErr) throw mErr;

  // 3. Books, each with its own copy of the cover in the friend's folder
  const rows = [];
  for (const [i, b] of friend.books.entries()) {
    const src = byKey.get(b.from);
    if (!src) { console.warn(`  (skipped ${b.from}: not on the admin's shelf)`); continue; }
    const coverPath = `${uid}/${b.from}.jpg`;
    const { error: rmErr } = await supabase.storage.from('covers').remove([coverPath]); // so copy() can't clash
    if (rmErr) throw rmErr;
    const { error: cpErr } = await supabase.storage.from('covers').copy(src.cover_path, coverPath);
    if (cpErr) throw new Error(`Copying cover for ${b.from}: ${cpErr.message}`);
    rows.push({
      owner_id: uid, import_key: `test:${b.from}`,
      title: src.title, author: src.author, language: src.language, categories: src.categories,
      summary: null, summary_language: null,
      read_season: b.season, read_year: b.year, read_season_label: b.label ?? null,
      cover_path: coverPath, created_at: new Date(Date.parse('2026-02-01T00:00:00Z') + i * 1000).toISOString(),
    });
  }
  const { error: bErr } = await supabase.from('books').upsert(rows, { onConflict: 'owner_id,import_key' });
  if (bErr) throw bErr;
  console.log(`${friend.display_name}: member, ${rows.length} books`);
}
console.log('Done. Open the Friends tab to see them.');
