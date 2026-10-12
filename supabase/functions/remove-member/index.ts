// remove-member: an admin removes someone from the circle.
//
// POST { user_id: <uuid>, delete_books?: boolean }   (with the admin's Authorization header)
// -> 200 { ok: true, deleted_books, deleted_files } | 401/403/400/404 { error }
//
// They lose access at once (their row in public.members goes), and the database then hides
// their books and photos from everyone. Their books and photos are kept, so a mistake can be
// undone by inviting them again, unless delete_books is true: then their books and every photo
// in their folder are deleted for good. An admin can't remove themselves.
//
// Runs with the service role because it deletes someone else's photos from Storage; it checks
// the caller is an admin first. SUPABASE_URL / SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY are
// provided by Supabase.

import { createClient } from 'npm:@supabase/supabase-js@2.117.3';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const url = Deno.env.get('SUPABASE_URL')!;
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

  // Who is asking? Only an admin may remove members.
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return json({ error: 'not_signed_in' }, 401);
  const asUser = createClient(url, anonKey, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } });
  const { data: userData, error: userError } = await asUser.auth.getUser(token);
  if (userError || !userData?.user) return json({ error: 'not_signed_in' }, 401);
  const { data: isAdmin } = await asUser.rpc('is_admin');
  if (isAdmin !== true) return json({ error: 'not_allowed' }, 403);

  let body: { user_id?: unknown; delete_books?: unknown };
  try { body = await req.json(); } catch { return json({ error: 'bad_request' }, 400); }
  const target = typeof body.user_id === 'string' ? body.user_id.toLowerCase() : '';
  if (!UUID.test(target)) return json({ error: 'bad_request' }, 400);
  if (target === userData.user.id) return json({ error: 'cannot_remove_self' }, 400);
  const deleteBooks = body.delete_books === true;

  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });

  // Access goes first, so even if a clean-up step below fails they're already out.
  const { data: removed, error: removeError } = await admin.from('members').delete().eq('user_id', target).select('user_id');
  if (removeError) { console.error('remove member failed', removeError.message); return json({ error: 'server_error' }, 500); }
  if (!removed?.length) return json({ error: 'not_a_member' }, 404);

  let deletedBooks = 0, deletedFiles = 0;
  if (deleteBooks) {
    // Every photo in their folder ({user id}/…, including per-book subfolders), then the books.
    const paths = await listFolder(admin, target);
    for (let i = 0; i < paths.length; i += 100) {
      const { data, error } = await admin.storage.from('covers').remove(paths.slice(i, i + 100));
      if (error) { console.error('photo delete failed', error.message); return json({ error: 'photos_not_deleted' }, 500); }
      deletedFiles += data?.length || 0;
    }
    const { data: books, error: booksError } = await admin.from('books').delete().eq('owner_id', target).select('id');
    if (booksError) { console.error('book delete failed', booksError.message); return json({ error: 'books_not_deleted' }, 500); }
    deletedBooks = books?.length || 0;
  }

  return json({ ok: true, deleted_books: deletedBooks, deleted_files: deletedFiles });
});

// All file paths under a folder in the covers bucket, going into subfolders.
// deno-lint-ignore no-explicit-any
async function listFolder(admin: any, folder: string): Promise<string[]> {
  const out: string[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await admin.storage.from('covers').list(folder, { limit: 1000, offset });
    if (error) throw error;
    for (const item of data || []) {
      const path = `${folder}/${item.name}`;
      if (item.id) out.push(path);              // a file
      else out.push(...await listFolder(admin, path)); // a folder
    }
    if (!data || data.length < 1000) break;
  }
  return out;
}
