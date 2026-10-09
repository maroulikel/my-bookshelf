import { supabase } from './supabase.js';

const BUCKET = 'covers';
const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

// Storage paths for a book's images. Everything lives in the owner's folder, which is what
// the Storage rules check: only the owner can write in {user_id}/…
export const bookPaths = (userId, bookId) => ({
  cover: `${userId}/${bookId}/cover.jpg`,
  back: `${userId}/${bookId}/back.jpg`,
  backDisplay: `${userId}/${bookId}/back-display.jpg`,
});
// The smaller back-cover copy used for showing it (the big one is for reading its text).
export const backDisplayPath = (backPath) => (backPath ? backPath.replace(/back\.jpg$/, 'back-display.jpg') : null);

function uploadOnce(path, blob, token, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${url}/storage/v1/object/${BUCKET}/${path.split('/').map(encodeURIComponent).join('/')}`);
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.setRequestHeader('apikey', key);
    xhr.setRequestHeader('x-upsert', 'true');
    xhr.setRequestHeader('Content-Type', blob.type || 'image/jpeg');
    xhr.setRequestHeader('cache-control', 'max-age=31536000');
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress?.(e.loaded / e.total); };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) { onProgress?.(1); resolve(); return; }
      let message = `Upload failed (${xhr.status})`;
      try { message = JSON.parse(xhr.responseText).message || message; } catch { /* keep default */ }
      reject(Object.assign(new Error(message), { status: xhr.status }));
    };
    xhr.onerror = () => reject(new Error('Network error while uploading'));
    xhr.ontimeout = () => reject(new Error('The upload timed out'));
    xhr.timeout = 120000;
    xhr.send(blob);
  });
}

// Upload several files with combined progress (0…1). Each file is retried twice
// (not on "not allowed" errors, which won't fix themselves).
export async function uploadAll(files, onProgress) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Not signed in');
  const total = files.reduce((s, f) => s + f.blob.size, 0) || 1;
  const done = new Array(files.length).fill(0);
  const report = () => onProgress?.(done.reduce((s, v) => s + v, 0) / total);
  for (const [i, f] of files.entries()) {
    for (let attempt = 0; ; attempt++) {
      try {
        await uploadOnce(f.path, f.blob, session.access_token, (p) => { done[i] = p * f.blob.size; report(); });
        break;
      } catch (e) {
        if (attempt >= 2 || e.status === 400 || e.status === 401 || e.status === 403) throw e;
        await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
      }
    }
  }
}

export async function removeFiles(paths) {
  const list = paths.filter(Boolean);
  if (!list.length) return;
  const { error } = await supabase.storage.from(BUCKET).remove(list);
  if (error) throw error;
}
