// Creating, changing and deleting your own books. The database and Storage rules only allow
// the owner to do any of this; these functions just do it in a safe order.
import { supabase } from './supabase.js';
import { bookPaths, backDisplayPath, uploadAll, removeFiles } from './uploads.js';
import { forgetSignedUrls } from './books.js';

// The details form's fields. Phase 4's AI will fill in this same shape.
export const emptyDetails = () => ({
  title: '', author: '', language: 'el', categories: [], publisher: '', isbn: '', summary: '',
});

const clean = (s) => (s ?? '').trim() || null;

function detailColumns(details, previous) {
  const summary = clean(details.summary);
  const lang = details.language;
  // The summary is in the book's language; keep the old tag if the summary itself didn't change.
  const summaryLanguage = !summary ? null
    : previous && previous.summary === summary ? previous.summary_language
      : (lang === 'other' ? null : lang);
  return {
    title: details.title.trim(),
    author: details.author.trim(),
    language: lang,
    categories: details.categories,
    publisher: clean(details.publisher),
    isbn: clean(details.isbn),
    summary,
    summary_language: summaryLanguage,
  };
}

function readColumns(when, previous) {
  // Keep a "Winter 2024–25" label only if the reading time itself didn't change.
  const sameTime = previous && previous.read_season === when.season && previous.read_year === when.year;
  return {
    read_season: when.season,
    read_year: when.year,
    read_season_label: sameTime ? previous.read_season_label : null,
  };
}

// New book: upload the images first, then create the row. If creating the row fails,
// the uploaded images are removed again, so there's never a half-saved book.
export async function createBook({ userId, details, when, images, onProgress }) {
  const id = crypto.randomUUID();
  const paths = bookPaths(userId, id);
  const files = [{ path: paths.cover, blob: images.cover }];
  if (images.back) files.push({ path: paths.back, blob: images.back }, { path: paths.backDisplay, blob: images.backDisplay });
  await uploadAll(files, onProgress);
  const { data, error } = await supabase.from('books').insert({
    id,
    owner_id: userId,
    ...detailColumns(details),
    ...readColumns(when),
    cover_path: paths.cover,
    back_path: images.back ? paths.back : null,
  }).select('id').single();
  if (error) {
    await removeFiles(files.map((f) => f.path)).catch(() => {});
    throw error;
  }
  return data.id;
}

// Edit: replace any new images (same paths, overwritten), then update the row.
export async function updateBook({ userId, book, details, when, images, onProgress }) {
  const paths = bookPaths(userId, book.id);
  const files = [];
  if (images.cover) files.push({ path: paths.cover, blob: images.cover });
  if (images.back) files.push({ path: paths.back, blob: images.back }, { path: paths.backDisplay, blob: images.backDisplay });
  if (files.length) await uploadAll(files, onProgress);

  const update = { ...(details ? detailColumns(details, book) : {}), ...(when ? readColumns(when, book) : {}) };
  if (images.cover) update.cover_path = paths.cover;
  if (images.back) update.back_path = paths.back;
  const { error } = await supabase.from('books').update(update).eq('id', book.id).eq('owner_id', userId);
  if (error) throw error;

  // Imported books kept their covers at an older path; once replaced, remove the old file.
  const stale = [];
  if (images.cover && book.cover_path && book.cover_path !== paths.cover) stale.push(book.cover_path);
  if (images.back && book.back_path && book.back_path !== paths.back) stale.push(book.back_path, backDisplayPath(book.back_path));
  await removeFiles(stale).catch(() => {});
  forgetSignedUrls(userId, [book.cover_path, book.back_path, backDisplayPath(book.back_path), ...files.map((f) => f.path)]);
}

// Delete: the row first (so the book disappears even if file cleanup hiccups), then its images.
export async function deleteBook({ userId, book }) {
  const { error } = await supabase.from('books').delete().eq('id', book.id).eq('owner_id', userId);
  if (error) throw error;
  const paths = [book.cover_path, book.back_path, backDisplayPath(book.back_path)];
  await removeFiles(paths).catch(() => {});
  forgetSignedUrls(userId, paths);
}
