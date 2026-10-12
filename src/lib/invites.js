import { supabase } from './supabase.js';

// Invites and members (Phase 5). Creating, revoking and listing go through database functions
// that check the caller is an admin; removing a member goes through the remove-member Edge
// Function. Joining goes through redeem_invite, which uses each link only once.

const PENDING_KEY = 'bookshelf:invite';

export const inviteUrl = (token) => `${location.origin}/invite/${token}`;

// The invite token from /invite/<token>, if this is an invite link.
export function tokenFromPath(pathname) {
  const m = pathname.match(/^\/invite\/([A-Za-z0-9_-]{20,100})\/?$/);
  return m ? m[1] : null;
}

// The token is kept while the person signs in with Google (the redirect may come back to a
// different page), then forgotten once they're in.
export function rememberInvite(token) {
  try { sessionStorage.setItem(PENDING_KEY, token); localStorage.setItem(PENDING_KEY, token); } catch { /* ignore */ }
}
export function pendingInvite() {
  try { return sessionStorage.getItem(PENDING_KEY) || localStorage.getItem(PENDING_KEY); } catch { return null; }
}
export function forgetInvite() {
  try { sessionStorage.removeItem(PENDING_KEY); localStorage.removeItem(PENDING_KEY); } catch { /* ignore */ }
}

// { status: 'valid' | 'used' | 'expired' | 'revoked' | 'unknown', inviter } (no sign-in needed).
export async function inviteInfo(token) {
  const { data, error } = await supabase.rpc('invite_info', { p_token: token });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  return { status: row?.status || 'unknown', inviter: row?.inviter || '' };
}

// 'joined' | 'already_member' | 'used' | 'expired' | 'revoked' | 'unknown'
export async function redeemInvite(token) {
  const { data, error } = await supabase.rpc('redeem_invite', { p_token: token });
  if (error) throw error;
  return data;
}

export async function adminName() {
  const { data } = await supabase.rpc('admin_name');
  return data || '';
}

// ----- Admin -----

export async function createInvite(note) {
  const { data, error } = await supabase.rpc('create_invite', { p_note: note || null });
  if (error) {
    if (error.hint === 'too_many_pending' || /too many pending/i.test(error.message)) throw new Error('too_many_pending');
    throw error;
  }
  return Array.isArray(data) ? data[0] : data; // { token, expires_at }
}

export async function revokeInvite(token) {
  const { error } = await supabase.rpc('revoke_invite', { p_token: token });
  if (error) throw error;
}

// Newest first, each with its status: 'pending' | 'used' | 'expired' | 'revoked'.
export async function listInvites() {
  const { data, error } = await supabase.from('invites')
    .select('token, note, created_at, expires_at, used_by, used_at, revoked_at')
    .order('created_at', { ascending: false });
  if (error) throw error;
  const now = Date.now();
  return data.map((i) => ({
    ...i,
    status: i.revoked_at ? 'revoked' : i.used_at ? 'used' : Date.parse(i.expires_at) <= now ? 'expired' : 'pending',
  }));
}

// [{ user_id, display_name, email, joined_at, books, is_admin }]
export async function listMembers() {
  const { data, error } = await supabase.rpc('list_members');
  if (error) throw error;
  return data;
}

export async function removeMember(userId, deleteBooks) {
  const { data, error } = await supabase.functions.invoke('remove-member', { body: { user_id: userId, delete_books: deleteBooks } });
  if (error) {
    let code = '';
    try { code = (await error.context?.json())?.error || ''; } catch { /* ignore */ }
    throw new Error(code || error.message);
  }
  return data;
}

// ----- Profile -----

export async function saveProfile(userId, { displayName, shelfTitleEl, shelfTitleEn, finishWelcome }) {
  const values = { display_name: displayName, shelf_title_el: shelfTitleEl, shelf_title_en: shelfTitleEn };
  if (finishWelcome) values.onboarded_at = new Date().toISOString();
  // .select() so a silently-ignored update (0 rows) counts as a failure too.
  const { data, error } = await supabase.from('profiles').update(values).eq('id', userId).select('id');
  if (error) throw error;
  if (!data?.length) throw new Error('Profile not updated');
}

// A first guess at the shelf titles from a first name. Greek needs the genitive, which depends on
// the name's ending, so it's only a guess the person can edit:
//   -α / -η / -ω (and Latin -a)  → "Η βιβλιοθήκη της Μαρίας / Χρυσάνθης"
//   -ος → του …ου (Γιώργος → Γιώργου),  -ης → του …η (Γιάννης → Γιάννη),  -ας → του …α (Κώστας → Κώστα)
//   anything else → "Η βιβλιοθήκη του {name}"
export function guessShelfTitles(name) {
  const n = (name || '').trim();
  const en = n ? `${n}'s bookshelf` : '';
  if (!n) return { el: '', en };
  let el;
  if (/(ος|ός)$/.test(n)) el = `Η βιβλιοθήκη του ${n.slice(0, -2)}${n.endsWith('ός') ? 'ού' : 'ου'}`;
  else if (/(ης|ής)$/.test(n)) el = `Η βιβλιοθήκη του ${n.slice(0, -1)}`;
  else if (/(ας|άς)$/.test(n)) el = `Η βιβλιοθήκη του ${n.slice(0, -1)}`;
  else if (/[αάηήωώ]$/.test(n)) el = `Η βιβλιοθήκη της ${n}ς`;
  else if (/[aA]$/.test(n)) el = `Η βιβλιοθήκη της ${n}`;
  else el = `Η βιβλιοθήκη του ${n}`;
  return { el, en };
}
