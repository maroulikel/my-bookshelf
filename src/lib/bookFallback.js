// Reading a book without AI: when the AI can't be reached, find what we can from the back-cover
// text the phone read (tesseract.js) and the book databases. Keep in step with the same helpers
// in supabase/functions/read-book/index.ts (the server's fallback when the AI fails).

const LOOKUP_TIMEOUT_MS = 5000;

// A valid ISBN-13 (digits only) found in the lines, or ''. Looks for "ISBN 978-…" first, then a
// 13-digit barcode number starting 978/979; ISBN-10 is converted. Checksums must add up.
export function isbnFromLines(lines) {
  const text = lines.map((l) => l.t).join('\n');
  const candidates = [
    ...[...text.matchAll(/ISBN[\s:‑-]*([0-9Xx][0-9Xx\s‑-]{8,20})/gi)].map((m) => m[1]),
    ...[...text.matchAll(/97[89][\d\s‑-]{10,16}/g)].map((m) => m[0]),
  ];
  for (const c of candidates) {
    const isbn = normaliseIsbn(c);
    if (isbn) return isbn;
  }
  return '';
}

export function normaliseIsbn(raw) {
  const v = String(raw).toUpperCase().replace(/[^0-9X]/g, '');
  if (/^97[89]\d{10}$/.test(v)) {
    const sum = [...v.slice(0, 12)].reduce((a, d, i) => a + Number(d) * (i % 2 ? 3 : 1), 0);
    return (10 - (sum % 10)) % 10 === Number(v[12]) ? v : '';
  }
  if (/^\d{9}[\dX]$/.test(v)) {
    const sum = [...v].reduce((a, d, i) => a + (d === 'X' ? 10 : Number(d)) * (10 - i), 0);
    if (sum % 11 !== 0) return '';
    const core = '978' + v.slice(0, 9);
    const s13 = [...core].reduce((a, d, i) => a + Number(d) * (i % 2 ? 3 : 1), 0);
    return core + ((10 - (s13 % 10)) % 10);
  }
  return '';
}

// A best guess at the back-cover description: the paragraphs that read like prose. Leaves out
// review quotes and their sources, ISBN / barcode / price / web lines and short fragments.
export function summaryFromLines(lines) {
  // 10+ digits is a phone or barcode number (dates like "1937-1945" have fewer).
  const junk = (t) => /ISBN|www\.|https?:|@|€|τηλ\.|tel\./i.test(t) || (t.match(/\d/g) || []).length >= 10;
  const paragraphs = [];
  for (const { t, p } of lines) {
    if (junk(t)) continue;
    const last = paragraphs[paragraphs.length - 1];
    if (last && last.p === p) last.lines.push(t); else paragraphs.push({ p, lines: [t] });
  }
  const prose = paragraphs
    .map(({ lines: ls }) => joinLines(ls))
    .filter((text) => {
      const words = text.split(/\s+/).length;
      const quote = /^[«"“„]/.test(text) || /[»"”]\s*[-–—]?\s*\S{0,30}$/.test(text);
      return words >= 8 && !quote;
    });
  return prose.join('\n\n');
}

// Joins the lines of one paragraph, rejoining a word split with a hyphen at a line end.
function joinLines(ls) {
  return ls.reduce((acc, t) => {
    if (!acc) return t;
    if (/[-‐‑]$/.test(acc) && /^\p{Ll}/u.test(t)) return acc.replace(/[-‐‑]$/, '') + t;
    return `${acc} ${t}`;
  }, '');
}

// The book's language from the text: Greek letters mostly → el, Latin → en.
export function languageFromLines(lines) {
  const text = lines.map((l) => l.t).join(' ');
  const greek = (text.match(/\p{Script=Greek}/gu) || []).length;
  const latin = (text.match(/[A-Za-z]/g) || []).length;
  if (!greek && !latin) return 'el';
  return greek >= latin ? 'el' : 'en';
}

async function getJson(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), LOOKUP_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// Title, author and publisher for this exact ISBN, from Google Books and Open Library (both
// asked at once; either is enough). Empty strings when nothing is found.
export async function lookupIsbn(isbn) {
  const out = { title: '', author: '', publisher: '' };
  if (!isbn) return out;
  const [google, ol] = await Promise.all([
    getJson(`https://www.googleapis.com/books/v1/volumes?q=isbn:${isbn}`),
    getJson(`https://openlibrary.org/api/books?bibkeys=ISBN:${isbn}&format=json&jscmd=data`),
  ]);
  const vol = (google?.items || []).map((i) => i.volumeInfo)
    .find((v) => (v?.industryIdentifiers || []).some((id) => normaliseIsbn(id.identifier) === isbn));
  if (vol) {
    out.title = [vol.title, vol.subtitle].filter(Boolean).join(' – ');
    out.author = (vol.authors || []).join(', ');
    out.publisher = vol.publisher || '';
  }
  const book = ol?.[`ISBN:${isbn}`];
  if (book) {
    out.title ||= [book.title, book.subtitle].filter(Boolean).join(' – ');
    out.author ||= (book.authors || []).map((a) => a.name).join(', ');
    out.publisher ||= book.publishers?.[0]?.name || '';
  }
  return out;
}

// Everything we can find without the AI. Categories stay empty (the form asks for them).
export async function readWithoutAi(lines) {
  const isbn = isbnFromLines(lines);
  const found = await lookupIsbn(isbn);
  return {
    ...found,
    isbn,
    language: languageFromLines(lines),
    summary: summaryFromLines(lines),
    categories: [],
  };
}
