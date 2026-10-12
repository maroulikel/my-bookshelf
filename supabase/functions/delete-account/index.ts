// delete-account: someone deletes their own account, for good.
//
// POST (with the person's Authorization header, no body)
// -> 200 { ok: true, deleted_files } | 401/403/500 { error }
//
// Deletes every photo in their folder, then their sign-in account. The database removes the rest
// with it (membership, profile, books, invite link, reading limits all reference auth.users with
// on delete cascade). The last admin can't delete their account, so the circle always has one.
//
// Runs with the service role (deleting a sign-in account needs it); it only ever deletes the
// caller. SUPABASE_URL / SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.

import { createClient } from 'npm:@supabase/supabase-js@2.117.3';
import { deleteFolder } from '../_shared/covers.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const url = Deno.env.get('SUPABASE_URL')!;
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return json({ error: 'not_signed_in' }, 401);
  const asUser = createClient(url, anonKey, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } });
  const { data: userData, error: userError } = await asUser.auth.getUser(token);
  if (userError || !userData?.user) return json({ error: 'not_signed_in' }, 401);
  const me = userData.user.id;

  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });

  // Keep at least one admin.
  const { data: profile } = await admin.from('profiles').select('is_admin').eq('id', me).maybeSingle();
  if (profile?.is_admin) {
    const { count } = await admin.from('profiles').select('id', { count: 'exact', head: true }).eq('is_admin', true).neq('id', me);
    if (!count) return json({ error: 'last_admin' }, 403);
  }

  let deletedFiles = 0;
  try {
    deletedFiles = await deleteFolder(admin, me);
  } catch (e) {
    console.error('photo delete failed', (e as Error).message);
    return json({ error: 'photos_not_deleted' }, 500);
  }

  const { error: deleteError } = await admin.auth.admin.deleteUser(me);
  if (deleteError) { console.error('account delete failed', deleteError.message); return json({ error: 'server_error' }, 500); }

  return json({ ok: true, deleted_files: deletedFiles });
});
