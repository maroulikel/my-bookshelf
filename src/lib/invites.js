import { supabase } from './supabase.js';

// Invites and members (Phase 5). Every member has one invite link (my_invite) that never expires
// and works for many friends; joining goes through redeem_invite. Listing members (list_members)
// and removing them (the remove-member Edge Function) check the caller is an admin.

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

// { status: 'valid' | 'unknown', inviter } (no sign-in needed).
export async function inviteInfo(token) {
  const { data, error } = await supabase.rpc('invite_info', { p_token: token });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  return { status: row?.status || 'unknown', inviter: row?.inviter || '' };
}

// 'joined' | 'already_member' | 'unknown'
export async function redeemInvite(token) {
  const { data, error } = await supabase.rpc('redeem_invite', { p_token: token });
  if (error) throw error;
  return data;
}

// ----- Your invite link (any member) -----

// Your link's token: always the same, never expires, works for as many friends as you like.
export async function myInvite() {
  const { data, error } = await supabase.rpc('my_invite');
  if (error) throw error;
  return data;
}

// ----- Members (admins) -----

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

export async function saveProfile(userId, { displayName, pronouns, shelfTitleEl, shelfTitleEn, finishWelcome }) {
  const values = { display_name: displayName, pronouns, shelf_title_el: shelfTitleEl, shelf_title_en: shelfTitleEn };
  if (finishWelcome) values.onboarded_at = new Date().toISOString();
  // .select() so a silently-ignored update (0 rows) counts as a failure too.
  const { data, error } = await supabase.from('profiles').update(values).eq('id', userId).select('id');
  if (error) throw error;
  if (!data?.length) throw new Error('Profile not updated');
}

// The shelf titles from a first name and pronouns ('she' | 'he' | 'they'). Greek needs the
// genitive and an article:
//   she:  -α / -η / -ω get an -ς (Μαρία → της Μαρίας, Χρυσάνθη → της Χρυσάνθης)
//   he:   -ος → -ου (Γιώργος → του Γιώργου), -ης → -η (Γιάννης → του Γιάννη), -ας → -α (Κώστας → του Κώστα)
//   they: no article or ending: "Η βιβλιοθήκη: Άλεξ"
//   anything else (e.g. a Latin name) stays as it is. Without pronouns it guesses from the ending.
export function guessShelfTitles(name, pronouns) {
  const n = (name || '').trim();
  const en = n ? `${n}'s bookshelf` : '';
  if (!n) return { el: '', en };
  if (pronouns === 'they') return { el: `Η βιβλιοθήκη: ${n}`, en };
  const looksMale = /(ος|ός|ης|ής|ας|άς)$/.test(n);
  const male = pronouns ? pronouns === 'he' : looksMale;
  let el;
  if (male) {
    if (/(ος|ός)$/.test(n)) el = `του ${n.slice(0, -2)}${n.endsWith('ός') ? 'ού' : 'ου'}`;
    else if (/(ης|ής|ας|άς)$/.test(n)) el = `του ${n.slice(0, -1)}`;
    else el = `του ${n}`;
  } else {
    el = /[αάηήωώ]$/.test(n) ? `της ${n}ς` : `της ${n}`;
  }
  return { el: `Η βιβλιοθήκη ${el}`, en };
}

// ----- Deleting your own account -----

// Deletes your photos and your account for good (the delete-account Edge Function). Throws
// Error(code), e.g. 'last_admin'.
export async function deleteAccount() {
  const { error } = await supabase.functions.invoke('delete-account', { body: {} });
  if (error) {
    let code = '';
    try { code = (await error.context?.json())?.error || ''; } catch { /* ignore */ }
    throw new Error(code || error.message);
  }
}
