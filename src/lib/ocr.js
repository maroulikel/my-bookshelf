import { resize } from './imageProcessing.js';

// Reads the text on a back-cover photo, on the phone itself (tesseract.js). The engine and the
// Greek / English data (~5 MB, cached by the browser) are served by the app from /tesseract/
// (copied there by scripts/copy-tesseract.mjs) and only load when first needed.

const workers = {};

function getWorker(lang) {
  workers[lang] ??= (async () => {
    const { createWorker, OEM } = await import('tesseract.js');
    return createWorker(lang, OEM.LSTM_ONLY, {
      workerPath: '/tesseract/worker.min.js',
      corePath: '/tesseract',
      langPath: '/tesseract',
    });
  })().catch((e) => { delete workers[lang]; throw e; });
  return workers[lang];
}

// Returns the text lines in reading order: [{ t: text, p: paragraph number }], or [] if the
// text couldn't be read. Never throws. Greek first; mostly Latin letters → read again as English.
export async function readBackText(canvas) {
  try {
    const img = prepare(canvas);
    let lines = await recognise('ell', img);
    const letters = lines.map((l) => l.t).join('');
    const latin = (letters.match(/[A-Za-z]/g) || []).length, greek = (letters.match(/\p{Script=Greek}/gu) || []).length;
    if (latin > greek * 1.5) lines = await recognise('eng', img);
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

async function recognise(lang, img) {
  const worker = await getWorker(lang);
  const { data } = await worker.recognize(img, {}, { blocks: true });
  const raw = [];
  for (const block of data.blocks || []) {
    for (const para of block.paragraphs || []) {
      for (const line of para.lines || []) {
        const t = cleanLine(line.text || '');
        if (t && line.confidence > 30) raw.push({ t, left: line.bbox.x0, right: line.bbox.x1 });
      }
    }
  }
  return withParagraphs(raw);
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
