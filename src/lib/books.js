import { supabase } from './supabase.js';
import { backDisplayPath } from './uploads.js';

// Covers live in a private bucket, so the browser gets short-lived signed URLs.
// They're cached per user in localStorage and reused while they have plenty of life left,
// so the same URL (and the browser's cached image) is used on every reload: no flashing.
// The cache key includes the book's updated_at, so a replaced photo gets a fresh URL.
const SIGNED_URL_SECONDS = 24 * 60 * 60;
const REUSE_IF_VALID_FOR_MS = 60 * 60 * 1000;
const cacheKey = (userId) => `bookshelf:signed-urls:${userId}`;

function readCache(userId) {
  try { return JSON.parse(localStorage.getItem(cacheKey(userId))) || {}; } catch { return {}; }
}
function writeCache(userId, cache) {
  try { localStorage.setItem(cacheKey(userId), JSON.stringify(cache)); } catch { /* storage full or blocked: fine */ }
}

// One in-memory copy per user, so two shelves loading at once don't overwrite each other's entries.
const memoryCaches = new Map();
const cacheFor = (userId) => {
  if (!memoryCaches.has(userId)) memoryCaches.set(userId, readCache(userId));
  return memoryCaches.get(userId);
};

export function clearSignedUrlCache() {
  memoryCaches.clear();
  try {
    Object.keys(localStorage).filter((k) => k.startsWith('bookshelf:signed-urls:')).forEach((k) => localStorage.removeItem(k));
  } catch { /* ignore */ }
}

// Drop cached URLs for these paths (after a photo was replaced or deleted).
export function forgetSignedUrls(userId, paths) {
  const cache = cacheFor(userId);
  const set = new Set(paths.filter(Boolean));
  for (const k of Object.keys(cache)) if (set.has(k.split('|')[0])) delete cache[k];
  writeCache(userId, cache);
}

// items: [{ path, version }] → function (path, version) => url
async function signedUrls(userId, items) {
  const now = Date.now();
  const cache = cacheFor(userId);
  for (const k of Object.keys(cache)) if (cache[k].exp - now < REUSE_IF_VALID_FOR_MS) delete cache[k];
  const keyOf = (path, version) => `${path}|${version || ''}`;
  const missing = new Map();
  for (const { path, version } of items) if (path && !cache[keyOf(path, version)]) missing.set(path, version);
  if (missing.size) {
    const { data, error } = await supabase.storage.from('covers').createSignedUrls([...missing.keys()], SIGNED_URL_SECONDS);
    if (error) throw error;
    for (const item of data) {
      if (item.signedUrl) cache[keyOf(item.path, missing.get(item.path))] = { url: item.signedUrl, exp: now + SIGNED_URL_SECONDS * 1000 };
    }
    writeCache(userId, cache);
  }
  return (path, version) => (path && cache[keyOf(path, version)]?.url) || null;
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

const BOOK_COLUMNS = 'id, owner_id, title, author, language, publisher, isbn, categories, summary, summary_language, read_season, read_year, read_season_label, cover_path, back_path, created_at, updated_at';

async function withCoverUrls(viewerId, rows) {
  const urlFor = await signedUrls(viewerId, rows.flatMap((b) => [
    { path: b.cover_path, version: b.updated_at },
    { path: backDisplayPath(b.back_path), version: b.updated_at },
  ]));
  return rows.map((b) => toBook(b, urlFor));
}

function toBook(b, urlFor) {
  return {
    ...b,
    categories: b.categories || [],
    coverUrl: urlFor(b.cover_path, b.updated_at),
    backUrl: urlFor(backDisplayPath(b.back_path), b.updated_at),
    sortIndex: Date.parse(b.created_at) || 0,
  };
}

// One book, fresh from the database (after adding or editing it).
export async function loadBook(viewerId, id) {
  const { data, error } = await supabase.from('books').select(BOOK_COLUMNS).eq('id', id).single();
  if (error) throw error;
  const [book] = await withCoverUrls(viewerId, [data]);
  return book;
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
