import { supabase } from './supabase.js';
import { resize } from './imageProcessing.js';
import { readBackText, readIsbnText, readFrontGuess } from './ocr.js';
import { isbnFromLines, readWithoutAi } from './bookFallback.js';

// The longest we wait for the read-book Edge Function before using what the phone found itself.
const SERVER_TIMEOUT_MS = 105_000;

// Reads a book's details from its cover photos, as fast as possible and always with a result
// when anything is readable:
// 1. On the phone, at the same time: the back-cover text (so the AI never has to copy it), the
//    ISBN from the bottom of the back cover, and small copies of both photos.
// 2. The read-book Edge Function reads the details with AI and says which lines are the summary
//    (it also falls back to the book databases if the AI fails).
// 3. If the server can't be reached, is over the limit or fails: the phone looks the ISBN up in
//    the book databases itself and takes the summary from the text it read.
// Resolves to { status: 'ok', details, partial? } | { status: 'failed', reason }, never throws.
// reason: 'unreadable' | 'rate_limited' | 'offline' | 'error'
export async function readBook({ front, back }) {
  let lines = [];
  let isbn = '';
  try {
    const [frontData, backData, backLines, isbnText] = await Promise.all([
      toBase64(front, 1200),
      back ? toBase64(back, 1200) : null,
      back ? readBackText(back) : [],
      back ? readIsbnText(back) : '',
    ]);
    lines = backLines;
    isbn = isbnFromLines([{ t: isbnText }]) || isbnFromLines(lines);
    const body = { front: frontData };
    if (backData) body.back = backData;
    if (lines.length) body.lines = lines;
    if (isbn) body.isbn = isbn;

    const { data, error } = await withTimeout(supabase.functions.invoke('read-book', { body }), SERVER_TIMEOUT_MS);
    if (!error && data?.status === 'ok' && data.details) {
      // The server worked without the AI and found no title: read it off the front cover.
      if (!data.details.title) return { status: 'ok', details: await addFrontGuess(data.details, front), partial: true };
      return { status: 'ok', details: data.details };
    }
    const status = error?.context?.status;
    console.warn('Reading the book with AI failed:', status || error?.message || data?.status);
    return await withoutAi(lines, isbn, front, status === 429 ? 'rate_limited' : !error ? 'unreadable' : 'error');
  } catch (e) {
    console.warn('Reading the book failed:', e?.message || e);
    return withoutAi(lines, isbn, front, navigator.onLine ? 'error' : 'offline');
  }
}

// What the phone can find on its own: the book databases by ISBN, the summary from the back
// cover, the title and author from the front cover. A result if anything useful was found.
async function withoutAi(lines, isbn, front, reason) {
  try {
    let details = await readWithoutAi(isbn ? [...lines, { t: `ISBN ${isbn}`, p: -1 }] : lines);
    if (!details.title) details = await addFrontGuess(details, front);
    if (details.title || details.summary) return { status: 'ok', details, partial: true };
  } catch { /* nothing more to try */ }
  return { status: 'failed', reason };
}

async function addFrontGuess(details, front) {
  const guess = await readFrontGuess(front);
  return { ...details, title: details.title || guess.title, author: details.author || guess.author };
}

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timed out')), ms);
    promise.then((v) => { clearTimeout(timer); resolve(v); }, (e) => { clearTimeout(timer); reject(e); });
  });
}

async function toBase64(canvas, longSide) {
  const small = Math.max(canvas.width, canvas.height) > longSide ? resize(canvas, { longSide }) : canvas;
  const blob = await new Promise((r) => small.toBlob(r, 'image/jpeg', 0.85));
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
