import { supabase } from './supabase.js';

// Covers live in a private bucket, so the browser gets short-lived signed URLs.
// They're cached per user in localStorage and reused while they have plenty of life left,
// so the same URL (and the browser's cached image) is used on every reload: no flashing.
const SIGNED_URL_SECONDS = 24 * 60 * 60;
const REUSE_IF_VALID_FOR_MS = 60 * 60 * 1000;
const cacheKey = (userId) => `bookshelf:signed-urls:${userId}`;

function readCache(userId) {
  try { return JSON.parse(localStorage.getItem(cacheKey(userId))) || {}; } catch { return {}; }
}
function writeCache(userId, cache) {
  try { localStorage.setItem(cacheKey(userId), JSON.stringify(cache)); } catch { /* storage full or blocked: fine */ }
}
export function clearSignedUrlCache() {
  memoryCaches.clear();
  try {
    Object.keys(localStorage).filter((k) => k.startsWith('bookshelf:signed-urls:')).forEach((k) => localStorage.removeItem(k));
  } catch { /* ignore */ }
}

// One in-memory copy per user, so two shelves loading at once don't overwrite each other's entries.
const memoryCaches = new Map();

async function signedUrls(userId, paths) {
  const now = Date.now();
  if (!memoryCaches.has(userId)) memoryCaches.set(userId, readCache(userId));
  const cache = memoryCaches.get(userId);
  for (const p of Object.keys(cache)) if (cache[p].exp - now < REUSE_IF_VALID_FOR_MS) delete cache[p];
  const missing = [...new Set(paths.filter((p) => p && !cache[p]))];
  if (missing.length) {
    const { data, error } = await supabase.storage.from('covers').createSignedUrls(missing, SIGNED_URL_SECONDS);
    if (error) throw error;
    for (const item of data) {
      if (item.signedUrl) cache[item.path] = { url: item.signedUrl, exp: now + SIGNED_URL_SECONDS * 1000 };
    }
    writeCache(userId, cache);
  }
  return (path) => (path && cache[path]?.url) || null;
}

export async function isMember() {
  const { data, error } = await supabase.rpc('is_member');
  if (error) throw error;
  return data === true;
}

export async function saveLanguage(userId, lang) {
  // .select() so a silently-ignored update (0 rows) counts as a failure too.
  const { data, error } = await supabase.from('profiles').update({ ui_language: lang }).eq('id', userId).select('id');
  if (error) throw error;
  if (!data?.length) throw new Error('Profile not updated');
}

// Profiles of all members (RLS: only members can read them).
export async function loadMemberProfiles() {
  const [{ data: members, error: e1 }, { data: profiles, error: e2 }] = await Promise.all([
    supabase.from('members').select('user_id'),
    supabase.from('profiles').select('id, display_name, shelf_title_el, shelf_title_en, ui_language, is_admin'),
  ]);
  if (e1) throw e1;
  if (e2) throw e2;
  const memberIds = new Set(members.map((m) => m.user_id));
  return profiles.filter((p) => memberIds.has(p.id));
}

const BOOK_COLUMNS = 'id, owner_id, title, author, language, categories, summary, summary_language, read_season, read_year, read_season_label, cover_path, back_path, created_at';

async function withCoverUrls(viewerId, rows) {
  const urlFor = await signedUrls(viewerId, rows.flatMap((b) => [b.cover_path, b.back_path]));
  return rows.map((b, i) => ({
    ...b,
    categories: b.categories || [],
    coverUrl: urlFor(b.cover_path),
    backUrl: urlFor(b.back_path),
    sortIndex: i,
  }));
}

// One person's shelf.
export async function loadShelf(viewerId, ownerId) {
  const { data, error } = await supabase.from('books').select(BOOK_COLUMNS)
    .eq('owner_id', ownerId).order('created_at', { ascending: true });
  if (error) throw error;
  return withCoverUrls(viewerId, data);
}

// Every other member's books, never the viewer's own.
export async function loadFriendsBooks(viewerId) {
  const { data, error } = await supabase.from('books').select(BOOK_COLUMNS)
    .neq('owner_id', viewerId).order('created_at', { ascending: true });
  if (error) throw error;
  return withCoverUrls(viewerId, data);
}
