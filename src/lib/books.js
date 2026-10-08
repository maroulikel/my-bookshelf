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
  try {
    Object.keys(localStorage).filter((k) => k.startsWith('bookshelf:signed-urls:')).forEach((k) => localStorage.removeItem(k));
  } catch { /* ignore */ }
}

async function signedUrls(userId, paths) {
  const now = Date.now();
  const cache = readCache(userId);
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

export async function loadProfile(userId) {
  const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle();
  if (error) throw error;
  return data;
}

export async function loadShelf(viewerId, ownerId) {
  const { data, error } = await supabase
    .from('books')
    .select('id, title, author, language, categories, summary, summary_language, read_season, read_year, read_season_label, cover_path, back_path, created_at')
    .eq('owner_id', ownerId)
    .order('created_at', { ascending: true });
  if (error) throw error;
  const urlFor = await signedUrls(viewerId, data.flatMap((b) => [b.cover_path, b.back_path]));
  return data.map((b, i) => ({
    ...b,
    categories: b.categories || [],
    coverUrl: urlFor(b.cover_path),
    backUrl: urlFor(b.back_path),
    sortIndex: i,
  }));
}
