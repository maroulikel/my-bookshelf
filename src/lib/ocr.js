import { resize } from './imageProcessing.js';

// Reads the text on a back-cover photo, on the phone itself (tesseract.js). The engine and the
// Greek / English data (~5 MB, cached by the browser) are served by the app from /tesseract/
// (copied there by scripts/copy-tesseract.mjs) and only load when first needed.

const workers = {};

// One worker per job, so the main text and the ISBN can be read at the same time.
// `params`: extra tesseract settings for that worker (e.g. only digits for the ISBN).
function getWorker(name, lang, params) {
  workers[name] ??= (async () => {
    const { createWorker, OEM } = await import('tesseract.js');
    const worker = await createWorker(lang, OEM.LSTM_ONLY, {
      workerPath: '/tesseract/worker.min.js',
      corePath: '/tesseract',
      langPath: '/tesseract',
    });
    if (params) await worker.setParameters(params);
    return worker;
  })().catch((e) => { delete workers[name]; throw e; });
  return workers[name];
}

// The ISBN printed on the back cover ("ISBN 978-…" and the digits under the barcode), read from
// the bottom part of the photo with English letters and digits only: the Greek reading mangles
// it. Returns the raw text ('' if unreadable); bookFallback.isbnFromLines picks the ISBN out.
export async function readIsbnText(canvas) {
  try {
    const img = prepare(canvas);
    const top = Math.round(img.height * 0.6);
    const bottom = document.createElement('canvas');
    bottom.width = img.width; bottom.height = img.height - top;
    bottom.getContext('2d').drawImage(img, 0, top, img.width, bottom.height, 0, 0, img.width, bottom.height);
    const worker = await getWorker('isbn', 'eng', { tessedit_char_whitelist: '0123456789-ISBNX: ' });
    const { data } = await worker.recognize(bottom);
    return data.text || '';
  } catch {
    return '';
  }
}

// Returns the text lines in reading order: [{ t: text, p: paragraph number }], or [] if the
// text couldn't be read. Never throws. Greek first; mostly Latin letters → read again as English.
export async function readBackText(canvas) {
  try {
    const img = prepare(canvas);
    let lines = await recognise('ell', 'ell', img);
    const letters = lines.map((l) => l.t).join('');
    const latin = (letters.match(/[A-Za-z]/g) || []).length, greek = (letters.match(/\p{Script=Greek}/gu) || []).length;
    if (latin > greek * 1.5) lines = await recognise('eng', 'eng', img);
    return lines.slice(0, 200);
  } catch {
    return [];
  }
}

// Grey, about 2000 px on the long side, and dark text on light: covers often print light text on
// a dark background, which the text recognition reads much worse.
function prepare(canvas) {
  const src = Math.max(canvas.width, canvas.height) > 2000 ? resize(canvas, { longSide: 2000 }) : canvas;
  const out = document.createElement('canvas');
  out.width = src.width; out.height = src.height;
  const g = out.getContext('2d');
  g.drawImage(src, 0, 0);
  const image = g.getImageData(0, 0, out.width, out.height);
  const px = image.data;
  const grey = new Uint8ClampedArray(px.length / 4);
  for (let i = 0, k = 0; i < px.length; i += 4, k++) grey[k] = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
  const sorted = Uint8ClampedArray.from(grey).sort();
  const invert = sorted[sorted.length >> 1] < 110; // mostly dark → light text on dark
  for (let i = 0, k = 0; i < px.length; i += 4, k++) {
    const v = invert ? 255 - grey[k] : grey[k];
    px[i] = px[i + 1] = px[i + 2] = v;
  }
  g.putImageData(image, 0, 0);
  return out;
}

async function recognise(name, lang, img) {
  return withParagraphs(await rawLines(name, lang, img));
}

async function rawLines(name, lang, img) {
  const worker = await getWorker(name, lang);
  const { data } = await worker.recognize(img, {}, { blocks: true });
  const raw = [];
  for (const block of data.blocks || []) {
    for (const para of block.paragraphs || []) {
      for (const line of para.lines || []) {
        const t = cleanLine(line.text || '');
        if (t && line.confidence > 30) {
          raw.push({ t, left: line.bbox.x0, right: line.bbox.x1, h: line.bbox.y1 - line.bbox.y0 });
        }
      }
    }
  }
  return raw;
}

// Without the AI: a guess at the title and author from the front cover, from the big text (at
// least half the size of the biggest). Lines that look like a name (two or three words, letters
// only) are the author, even when printed biggest, as many Greek covers do; the biggest other
// big line is the title. Capitals are put in normal case. Returns '' for what isn't found.
export async function readFrontGuess(canvas) {
  try {
    // The photo as it is (only resized): turning dark covers negative, which helps the small
    // back-cover text, mangles big decorative cover lettering.
    const img = Math.max(canvas.width, canvas.height) > 2000 ? resize(canvas, { longSide: 2000 }) : canvas;
    const lines = (await rawLines('ell', 'ell', img)).filter((l) => /\p{L}{2}/u.test(l.t));
    if (!lines.length) return { title: '', author: '' };
    const tallest = Math.max(...lines.map((l) => l.h));
    // Same-size big lines that follow each other are one phrase ("ΓΙΑΝΝΗΣ" / "ΚΑΛΠΟΥΖΟΣ").
    const big = [];
    for (const l of lines.filter((x) => x.h >= tallest * 0.5)) {
      const prev = big[big.length - 1];
      if (prev && Math.abs(prev.h - l.h) <= prev.h * 0.15 && !prev.t.includes(' ') && !l.t.includes(' ')) {
        big[big.length - 1] = { ...prev, t: `${prev.t} ${l.t}` };
      } else big.push(l);
    }
    const isName = (t) => /^[\p{L}.'-]+(\s[\p{L}.'-]+){1,2}$/u.test(t);
    const names = big.filter((l) => isName(l.t));
    const others = big.filter((l) => !isName(l.t)).sort((a, b) => b.h - a.h);
    // Two big name-like lines in a row (first name, surname) make one name.
    const author = names.length ? names.filter((l) => l.h >= names[0].h * 0.8).map((l) => l.t).join(' ') : '';
    const title = others[0]?.t || (names.length > 1 ? '' : big.find((l) => !names.includes(l))?.t || '');
    return { title: normalCase(title), author: normalCase(author) };
  } catch {
    return { title: '', author: '' };
  }
}

// "ΓΙΑΝΝΗΣ ΚΑΛΠΟΥΖΟΣ" -> "Γιαννης Καλπουζος" (capitals carry no accents; the person can add
// them). Mixed-case text is left as it is.
function normalCase(text) {
  if (!text || text !== text.toUpperCase()) return text;
  return text.toLowerCase().replace(/(^|\s)(\p{L})/gu, (m, s, c) => s + c.toUpperCase());
}

// Paragraphs, from the layout: a line that ends a sentence well short of the text's right edge
// closes its paragraph (the recognition's own paragraph guesses are unreliable on covers).
function withParagraphs(raw) {
  if (!raw.length) return [];
  const widths = raw.map((l) => l.right).sort((a, b) => a - b);
  const right = widths[Math.floor(widths.length * 0.8)];
  const lefts = raw.map((l) => l.left).sort((a, b) => a - b);
  const span = Math.max(1, right - lefts[Math.floor(lefts.length * 0.2)]);
  let p = 0;
  return raw.map((l) => {
    const line = { t: l.t, p };
    if (/[.!;…»"”)]$/.test(l.t) && l.right < right - span * 0.06) p++;
    return line;
  });
}

// Old-style (polytonic) marks the recognition sometimes picks → today's single accent; a
// one-syllable word loses it ("καὶ" → "και", "τοῦ" → "του"). Micro sign → μ. Stray marks
// and lone letters at either end of the line (from the cover's edge or artwork) go.
const BREATHINGS = /[̓̔̓]/g;
const OTHER_ACCENTS = /[̀͂]/g;
const HAS_OTHER_ACCENT = /[̀͂]/;
const VOWEL_GROUPS = /(?:αι|ει|οι|υι|ου|αυ|ευ|ηυ|[αεηιουω])/gi;
const LONE_WORDS = new Set(['ο', 'η', 'ή', 'ω', 'a', 'i']);

function monotonic(word) {
  let w = word.normalize('NFD').replace(BREATHINGS, '');
  if (HAS_OTHER_ACCENT.test(w)) {
    const letters = w.replace(/\p{M}/gu, '').toLowerCase();
    const syllables = (letters.match(VOWEL_GROUPS) || []).length;
    w = syllables <= 1 ? w.replace(OTHER_ACCENTS, '') : w.replace(OTHER_ACCENTS, '́');
  }
  return w.normalize('NFC');
}

function cleanLine(text) {
  let t = text.replace(/µ/g, 'μ')
    .replace(/[᾽᾿-῁῍-῏῝-῟῭-`´῾]/g, '') // stand-alone old-style marks
    .replace(/\s+/g, ' ').trim();
  t = t.split(' ').map(monotonic).join(' ');
  t = t.replace(/^[^\p{L}\p{N}«"“(—–]+/u, '').replace(/[\s|:_~{}[\]\\/]+$/u, '');
  // A lone letter at the start that isn't a word on its own ("χ Και…") is noise from the edge.
  const first = t.match(/^(\p{L})\s/u);
  if (first && !LONE_WORDS.has(first[1].toLowerCase())) t = t.slice(2);
  return t.slice(0, 300);
}
