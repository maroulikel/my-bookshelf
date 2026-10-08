// DEV ONLY: deletes the fake members made by seed-test-friends.js completely:
// their cover files, books, membership, profile and account.
// Usage:  npm run remove:test-friends -- --yes      (without --yes it only shows what it would do)
// Safe to run more than once.
import { supabase, TEST_FRIENDS, findUser, requireConfirmation } from './test-friends.common.js';

requireConfirmation('permanently delete these test members and everything they own');

for (const friend of TEST_FRIENDS) {
  const user = await findUser(friend.email);
  if (!user) { console.log(`${friend.display_name}: not found (already removed)`); continue; }
  const uid = user.id;
  if (!user.user_metadata?.test_friend) {
    console.error(`${friend.email} exists but wasn't created by the seed script. Not touching it.`);
    continue;
  }

  // Storage files aren't deleted by the database cascade, so remove the folder first.
  const { data: files, error: lsErr } = await supabase.storage.from('covers').list(uid, { limit: 1000 });
  if (lsErr) throw lsErr;
  if (files.length) {
    const { error } = await supabase.storage.from('covers').remove(files.map((f) => `${uid}/${f.name}`));
    if (error) throw error;
  }
  // Explicit deletes (the account delete below would cascade these too).
  for (const [table, column] of [['books', 'owner_id'], ['members', 'user_id'], ['profiles', 'id']]) {
    const { error } = await supabase.from(table).delete().eq(column, uid);
    if (error) throw error;
  }
  const { error: uErr } = await supabase.auth.admin.deleteUser(uid);
  if (uErr) throw uErr;
  console.log(`${friend.display_name}: removed (${files.length} cover files, books, membership, profile, account)`);
}
