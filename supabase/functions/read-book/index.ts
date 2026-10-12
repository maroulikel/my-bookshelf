// read-book: reads a book's details from photos of its front and back cover.
//
// POST { front: <base64 JPEG>, back?: <base64 JPEG>, lines?: [{ t: text, p: paragraph }] }
//      (with the member's Authorization header). `lines` is the back-cover text, read on the phone.
// -> 200 { status: 'ok', details, sources } | 200 { status: 'unreadable' }
// -> 401/403 not signed in / not a member, 429 rate limited, 4xx/5xx other errors: { error }
//
// 1. Gemini (Google's AI, free tier) reads title, author, language, publisher and ISBN, picks
//    categories from the app's fixed list, and says which of the phone's text lines are the
//    back-cover summary. It never copies the summary itself: Google refuses to repeat published
//    text word for word, so the summary is put together here from the phone's own lines.
// 2. If there's a valid ISBN, Google Books and Open Library fill in what's still missing, for that
//    exact ISBN only (this edition, not other editions or translations).
//
// Secrets (Supabase dashboard > Edge Functions > Secrets): GEMINI_API_KEY (free from Google AI
// Studio), optional GEMINI_MODEL.
// SUPABASE_URL / SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.

import { createClient } from 'npm:@supabase/supabase-js@2.117.3';

// Started in this order (see gemini(): a slow model doesn't hold up the next). The free tier is
// often busy; the lite model is usually free and fast, so it comes second.
// GEMINI_MODEL (optional secret) goes first if set.
const MODELS = [...new Set([Deno.env.get('GEMINI_MODEL'), 'gemini-3.8-flash', 'gemini-flash-lite-latest', 'gemini-3.7-flash', 'gemini-3.5-flash'].filter(Boolean))] as string[];
const HEDGE_AFTER_MS = 8_000;    // no answer yet: start the next model as well
const CALL_TIMEOUT_MS = 60_000;  // the longest one model may take
const TOTAL_BUDGET_MS = 100_000; // everything together (Supabase allows 150 s)
const MAX_IMAGE_CHARS = 4_000_000; // ~3 MB per photo after base64; the app sends far less
const LOOKUP_TIMEOUT_MS = 5000;

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

type Line = { t: string; p: number };
type Details = {
  title: string; author: string; language: 'el' | 'en' | 'other';
  publisher: string; isbn: string; summary: string; categories: string[];
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const apiKey = Deno.env.get('GEMINI_API_KEY');
  const url = Deno.env.get('SUPABASE_URL')!;
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  if (!apiKey) return json({ error: 'not_configured' }, 503);

  // Who is asking? Only signed-in members may use this.
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return json({ error: 'not_signed_in' }, 401);
  const asUser = createClient(url, anonKey, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } });
  const { data: userData, error: userError } = await asUser.auth.getUser(token);
  if (userError || !userData?.user) return json({ error: 'not_signed_in' }, 401);
  const { data: isMember } = await asUser.rpc('is_member');
  if (isMember !== true) return json({ error: 'not_member' }, 403);

  let body: { front?: unknown; back?: unknown; lines?: unknown; isbn?: unknown };
  try { body = await req.json(); } catch { return json({ error: 'bad_request' }, 400); }
  const front = typeof body.front === 'string' ? body.front : '';
  const back = typeof body.back === 'string' ? body.back : '';
  if (!front || front.length > MAX_IMAGE_CHARS || back.length > MAX_IMAGE_CHARS || !isBase64(front) || (back && !isBase64(back))) {
    return json({ error: 'bad_request' }, 400);
  }
  const lines: Line[] = (Array.isArray(body.lines) ? body.lines : [])
    .filter((l): l is Line => !!l && typeof l.t === 'string' && Number.isInteger(l.p))
    .slice(0, 200)
    .map((l) => ({ t: l.t.slice(0, 300), p: l.p }));
  // The ISBN the phone read from the bottom of the back cover (checked here again).
  const isbnHint = typeof body.isbn === 'string' ? normaliseIsbn(body.isbn) : '';

  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
  const { data: readId, error: limitError } = await admin.rpc('claim_ai_read', { p_user: userData.user.id });
  if (limitError) { console.error('rate limit check failed', limitError.message); return json({ error: 'server_error' }, 500); }
  if (!readId) return json({ error: 'rate_limited' }, 429);
  // How this reading went, kept with the usage row (never the photos), to explain failures.
  const record = (outcome: string, detail = '') =>
    admin.from('ai_reads').update({ outcome, detail: detail.slice(0, 500) }).eq('id', readId).then(() => {}, () => {});

  const { data: categoryList } = await admin.rpc('allowed_categories');
  const categories: string[] = Array.isArray(categoryList) ? categoryList : [];

  let read: (Details & { readable: boolean }) | null;
  const notes: string[] = [];
  const sources: string[] = [];
  try {
    read = await readPhotos(apiKey, front, back, lines, categories, notes);
    sources.push('photos');
  } catch (e) {
    // The AI failed (busy, slow, refused): still find what we can, from the ISBN the phone read
    // and the back-cover text, so the person gets a filled-in form instead of an empty one.
    const message = e instanceof Error ? e.message : String(e);
    console.error('reading failed', message);
    notes.push(`AI failed: ${message.slice(0, 200)}`);
    read = { ...withoutAi(lines, isbnHint), readable: true };
    sources.push('text');
  }
  if (!read || !read.readable) {
    await record('unreadable', [...notes, read ? 'readable=false' : 'no answer'].join('; '));
    return json({ status: 'unreadable' });
  }

  const details: Details = clean(read, categories);
  if (!details.isbn && isbnHint) details.isbn = isbnHint; // the AI missed it, the phone didn't

  // Fill the gaps from book databases, for this exact ISBN only.
  if (details.isbn && (!details.title || !details.author || !details.publisher || !details.categories.length)) {
    const found = await lookupIsbn(details.isbn);
    if (found.source) {
      sources.push(...found.source);
      if (!details.title && found.title) details.title = found.title;
      if (!details.author && found.author) details.author = found.author;
      if (!details.publisher && found.publisher) details.publisher = found.publisher;
      // (Only when the AI is working: if it just failed, asking it again would only add waiting.)
      if (!details.categories.length && found.subjects.length && sources.includes('photos')) {
        try {
          details.categories = (await pickCategories(apiKey, details, found.subjects, categories))
            .filter((c) => categories.includes(c)).slice(0, 3);
        } catch { /* categories stay empty: the person picks them */ }
      }
    }
  }

  // Which details were found (names only, never the text), to explain a "form instead of approve".
  const found = (['title', 'author', 'publisher', 'isbn', 'summary'] as const).filter((k) => details[k]);
  if (details.categories.length) found.push('categories' as never);
  notes.push(`found: ${found.join(', ') || 'nothing'}`);
  // Without the AI, a result only if something useful was found.
  if (!sources.includes('photos') && !details.title && !details.summary) {
    await record('ai_failed', notes.join('; '));
    return json({ error: 'ai_failed' }, 502);
  }
  await record(sources.includes('photos') ? 'ok' : 'fallback', notes.join('; '));
  return json({ status: 'ok', details, sources });
});

// ---------------------------------------------------------------------------------------------
// Gemini

const READ_PROMPT = `You are given photos of a physical book: the front cover, and usually the back cover.
Read the details of THIS edition exactly as printed. Never guess or fill in from memory: if something
is not visible on the photos, leave it empty. Never translate anything.

- title: the title as printed on the front cover, in its own language and script. If there is a
  subtitle, add it after " – " (e.g. "Μεθυστής – Στα χώματα της Κρήτης"). Use normal capitalisation
  even if the cover is in capitals, with correct accents (e.g. "ΤΟ ΝΗΣΙ" -> "Το νησί").
- author: the author's name as printed, in normal capitalisation with correct accents
  (e.g. "ΓΙΑΝΝΗΣ ΚΑΛΠΟΥΖΟΣ" -> "Γιάννης Καλπούζος"). Several authors: separate with ", ".
  Not the translator or illustrator.
- language: the language the book is written in: "el" (Greek), "en" (English) or "other".
- publisher: the publisher's name if printed (logo or text on either cover), in normal
  capitalisation with correct accents (e.g. "ΨΥΧΟΓΙΟΣ" -> "Ψυχογιός"), else "".
- isbn: the ISBN printed on the back cover (usually near the barcode, e.g. "ISBN 978-960-..."),
  or the 13-digit number under the barcode if it starts with 978 or 979. Digits only (and a final X
  for ISBN-10). "" if not readable with certainty.
- summaryLines: the numbers of the back-cover text lines (from the numbered list you are given,
  which was read from the back cover) that make up the description of the story, in order. Leave
  out lines with review quotes and praise with their sources, prizes, sales figures, the author's
  biography, prices, barcodes, ISBN, web addresses and publisher details. Give only the numbers,
  never copy the text. [] if there is no list or no description.
- fixes: corrections for mistakes of the automatic reading in those summary lines, checked against
  the back-cover photo: the line number, the wrong text exactly as it appears in that line (one or
  two words, or a punctuation mark with the word before it), and what the photo really shows. Keep
  each one short. Include a fix only when you can see the right text on the photo. [] if none.
- categories: 1 to 3 categories from the allowed list that best describe the book, judging by the
  covers and the description. [] only if there is nothing to go on.
- readable: false if the photos don't show a book cover at all, otherwise true.
Answer with JSON in the given shape.`;

function detailsSchema(categories: string[]) {
  return {
    type: 'OBJECT',
    properties: {
      readable: { type: 'BOOLEAN' },
      title: { type: 'STRING' },
      author: { type: 'STRING' },
      language: { type: 'STRING', enum: ['el', 'en', 'other'] },
      publisher: { type: 'STRING' },
      isbn: { type: 'STRING' },
      summaryLines: { type: 'ARRAY', items: { type: 'INTEGER' } },
      fixes: {
        type: 'ARRAY',
        maxItems: 80,
        items: {
          type: 'OBJECT',
          properties: { line: { type: 'INTEGER' }, from: { type: 'STRING' }, to: { type: 'STRING' } },
          required: ['line', 'from', 'to'],
        },
      },
      categories: { type: 'ARRAY', items: { type: 'STRING', enum: categories }, maxItems: 3 },
    },
    required: ['readable', 'title', 'author', 'language', 'publisher', 'isbn', 'summaryLines', 'fixes', 'categories'],
  };
}

async function readPhotos(apiKey: string, front: string, back: string, lines: Line[], categories: string[], notes: string[]) {
  const image = (data: string) => ({ inline_data: { mime_type: 'image/jpeg', data } });
  const parts: unknown[] = [{ text: 'Front cover:' }, image(front)];
  if (back) parts.push({ text: 'Back cover:' }, image(back));
  else parts.push({ text: 'There is no back cover photo.' });
  parts.push({
    text: lines.length
      ? `Back-cover text lines (read automatically, may contain small mistakes):\n${lines.map((l, i) => `${i}: ${l.t}`).join('\n')}`
      : 'There is no list of back-cover text lines: set summaryLines to [].',
  });
  notes.push(`${lines.length} text lines`);
  const r = await gemini(apiKey, READ_PROMPT, parts, detailsSchema(categories), notes) as
    (Omit<Details, 'summary'> & { readable: boolean; summaryLines?: number[]; fixes?: Fix[] }) | null;
  if (!r) return null;
  const applied = applyFixes(lines, r.fixes);
  notes.push(`${applied} word fixes`);
  return { ...r, summary: summaryFrom(lines, r.summaryLines) };
}

type Fix = { line: number; from: string; to: string };

// Applies the AI's small corrections to the phone's text lines (each a few characters, at most
// 40, and only where the wrong text really is in that line). Returns how many were applied.
function applyFixes(lines: Line[], fixes: unknown) {
  let applied = 0;
  for (const f of Array.isArray(fixes) ? fixes.slice(0, 80) : []) {
    const { line, from, to } = (f || {}) as Partial<Fix>;
    if (!Number.isInteger(line) || line! < 0 || line! >= lines.length) continue;
    if (typeof from !== 'string' || typeof to !== 'string' || !from || from.length > 40 || to.length > 40) continue;
    if (!lines[line!].t.includes(from)) continue;
    lines[line!] = { ...lines[line!], t: lines[line!].t.replace(from, to) };
    applied++;
  }
  return applied;
}

// Without the AI: the ISBN from the phone, the language and a best guess at the description from
// the back-cover text (the paragraphs that read like prose; review quotes, ISBN, price and web
// lines left out). Title, author and publisher then come from the ISBN lookup. Keep in step with
// src/lib/bookFallback.js (the phone's own fallback).
function withoutAi(lines: Line[], isbn: string): Details {
  // 10+ digits is a phone or barcode number (dates like "1937-1945" have fewer).
  const junk = (t: string) => /ISBN|www\.|https?:|@|€|τηλ\.|tel\./i.test(t) || (t.match(/\d/g) || []).length >= 10;
  const paragraphs: { p: number; idx: number[] }[] = [];
  lines.forEach(({ t, p }, i) => {
    if (junk(t)) return;
    const last = paragraphs[paragraphs.length - 1];
    if (last && last.p === p) last.idx.push(i); else paragraphs.push({ p, idx: [i] });
  });
  const picked = paragraphs
    .filter(({ idx }) => {
      const text = summaryFrom(lines, idx);
      const quote = /^[«"“„]/.test(text) || /[»"”]\s*[-–—]?\s*\S{0,30}$/.test(text);
      return text.split(/\s+/).length >= 8 && !quote;
    })
    .flatMap(({ idx }) => idx);
  const text = lines.map((l) => l.t).join(' ');
  const greek = (text.match(/\p{Script=Greek}/gu) || []).length, latin = (text.match(/[A-Za-z]/g) || []).length;
  return {
    title: '', author: '', publisher: '', isbn,
    language: greek >= latin ? 'el' : 'en',
    summary: summaryFrom(lines, picked),
    categories: [],
  };
}

// Puts the summary together from the chosen lines: lines of one paragraph are joined (a word split
// with a hyphen at the end of a line is rejoined), paragraphs are separated by a blank line.
function summaryFrom(lines: Line[], picked: unknown) {
  const idx = [...new Set((Array.isArray(picked) ? picked : []).filter((i) => Number.isInteger(i) && i >= 0 && i < lines.length))]
    .sort((a, b) => a - b);
  const paragraphs: string[] = [];
  let current = '', prev = -2;
  for (const i of idx) {
    const { t, p } = lines[i];
    const newParagraph = !current || i !== prev + 1 || p !== lines[prev].p;
    if (newParagraph) {
      if (current) paragraphs.push(current);
      current = t;
    } else if (/[-‐‑]$/.test(current) && /^\p{Ll}/u.test(t)) {
      current = current.replace(/[-‐‑]$/, '') + t; // "ανα-" + "ρωτιέται" -> "αναρωτιέται"
    } else {
      current += ' ' + t;
    }
    prev = i;
  }
  if (current) paragraphs.push(current);
  return paragraphs.join('\n\n');
}

// Google answered but held back the text (e.g. finish reason RECITATION or SAFETY).
class BlockedError extends Error {}

async function pickCategories(apiKey: string, d: Details, subjects: string[], categories: string[]) {
  const result = await gemini(
    apiKey,
    'Pick 1 to 3 categories from the allowed list that best describe this book. Use only the information given.',
    [{ text: `Title: ${d.title}
Author: ${d.author}
Subjects from book databases: ${subjects.slice(0, 30).join('; ')}
Description: ${d.summary.slice(0, 1500)}` }],
    { type: 'OBJECT', properties: { categories: { type: 'ARRAY', items: { type: 'STRING', enum: categories }, maxItems: 3 } }, required: ['categories'] },
  ) as { categories?: string[] } | null;
  return Array.isArray(result?.categories) ? result!.categories : [];
}

// Calls the Gemini API for a JSON answer in the given shape, going down MODELS when a model is
// busy (429/503), unavailable (404) or too slow. Other errors (e.g. a bad key) stop right away.
//
// Hedged: the first model starts at once; if it hasn't answered within HEDGE_AFTER_MS (or it
// fails), the next one starts too, and so on. The first good answer wins and the others are
// cancelled. On a busy day this turns a 90 s wait (one slow model after another) into the time
// of the fastest model.
async function gemini(apiKey: string, system: string, parts: unknown[], schema: unknown, notes: string[] = []) {
  const started = Date.now();
  const problems: string[] = [];
  const controllers: AbortController[] = [];
  let lightThinking = true; // dropped if a model doesn't accept the setting

  // One model, once (plus one retry without the thinking setting if it rejects it).
  const attempt = async (model: string, ctrl: AbortController): Promise<unknown> => {
    const timer = setTimeout(() => ctrl.abort(), CALL_TIMEOUT_MS);
    try {
      for (;;) {
        const generationConfig: Record<string, unknown> = { temperature: 0, responseMimeType: 'application/json', responseSchema: schema };
        // Reading needs little reasoning; less "thinking" makes the answer much faster.
        const withThinking = lightThinking;
        if (withThinking) generationConfig.thinkingConfig = { thinkingLevel: 'low' };
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: 'POST',
          signal: ctrl.signal,
          headers: { 'x-goog-api-key': apiKey, 'content-type': 'application/json' },
          body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts }], generationConfig }),
        });
        if (res.status === 429 || res.status === 404 || res.status >= 500) throw new Retry(`${model}: ${res.status}`);
        if (!res.ok) {
          const body = (await res.text()).slice(0, 300);
          if (res.status === 400 && withThinking && /thinking/i.test(body)) {
            lightThinking = false; // this model doesn't take the setting: ask it again without
            notes.push(`${model}: no thinking setting`);
            continue;
          }
          throw new Error(`Gemini API ${res.status} (${model}): ${body}`); // e.g. a bad key: stop
        }
        const data = await res.json();
        const candidate = data.candidates?.[0];
        const text = (candidate?.content?.parts || []).map((p: { text?: string }) => p.text || '').join('');
        const reason = candidate?.finishReason || data.promptFeedback?.blockReason || '';
        if (['RECITATION', 'SAFETY', 'BLOCKLIST', 'PROHIBITED_CONTENT', 'OTHER'].includes(reason) && (!text || reason === 'RECITATION')) {
          throw new BlockedError(`${model}: ${reason}`);
        }
        if (!text) throw new Retry(`${model}: empty answer (${reason || 'no reason'})`);
        try {
          const parsed = JSON.parse(text);
          notes.push(`${model} answered in ${Math.round((Date.now() - started) / 1000)}s`);
          return parsed;
        } catch {
          throw new Retry(`${model}: unreadable answer (${reason || 'no reason'})`);
        }
      }
    } catch (e) {
      if (ctrl.signal.aborted && !(e instanceof Retry)) throw new Retry(`${model}: too slow`);
      throw e;
    } finally {
      clearTimeout(timer);
    }
  };

  return await new Promise((resolve, reject) => {
    let next = 0, running = 0, done = false;
    let hedge: ReturnType<typeof setTimeout> | undefined;
    const overall = setTimeout(() => finish(new Error(`No usable answer: ${[...problems, 'out of time'].join(', ')}`)), TOTAL_BUDGET_MS);
    const finish = (err: unknown, value?: unknown) => {
      if (done) return;
      done = true;
      clearTimeout(overall); clearTimeout(hedge);
      controllers.forEach((c) => c.abort()); // cancel the models still working
      if (err) reject(err); else resolve(value);
    };
    const launch = () => {
      if (done) return;
      if (next >= MODELS.length) {
        if (!running) finish(new Error(`No usable answer: ${problems.join(', ') || 'out of time'}`));
        return;
      }
      const model = MODELS[next++];
      const ctrl = new AbortController();
      controllers.push(ctrl);
      running++;
      clearTimeout(hedge);
      hedge = setTimeout(launch, HEDGE_AFTER_MS); // no answer yet: bring in the next model too
      attempt(model, ctrl).then(
        (value) => { running--; finish(null, value); },
        (e) => {
          running--;
          if (done) return;
          if (e instanceof Retry) { problems.push(e.message); launch(); } // busy or slow: next model now
          else { notes.push(...problems); finish(e); }                    // blocked or a real error
        },
      );
    };
    launch();
  });
}

// A model was busy, slow or gave an unusable answer: worth trying the next one.
class Retry extends Error {}

// ---------------------------------------------------------------------------------------------
// Cleaning and ISBN lookups

function clean(r: Partial<Details>, categories: string[]): Details {
  const s = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  return {
    title: s(r.title, 300),
    author: s(r.author, 300),
    language: r.language === 'el' || r.language === 'en' ? r.language : 'other',
    publisher: s(r.publisher, 200),
    isbn: normaliseIsbn(s(r.isbn, 40)),
    summary: s(r.summary, 6000).replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n'),
    categories: [...new Set((Array.isArray(r.categories) ? r.categories : []).filter((c) => categories.includes(c)))].slice(0, 3),
  };
}

// Returns a valid ISBN-13 (digits only), or '' if the checksum doesn't add up.
function normaliseIsbn(raw: string) {
  const v = raw.toUpperCase().replace(/[^0-9X]/g, '');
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

async function getJson(u: string) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), LOOKUP_TIMEOUT_MS);
  try {
    const res = await fetch(u, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function lookupIsbn(isbn: string) {
  const out = { title: '', author: '', publisher: '', subjects: [] as string[], source: [] as string[] };
  const [google, openLibrary] = await Promise.all([
    getJson(`https://www.googleapis.com/books/v1/volumes?q=isbn:${isbn}`),
    getJson(`https://openlibrary.org/api/books?bibkeys=ISBN:${isbn}&format=json&jscmd=data`),
  ]);

  // Google Books: only a volume that really carries this ISBN.
  const vol = (google?.items || []).map((i: { volumeInfo?: Record<string, unknown> }) => i.volumeInfo)
    .find((v: { industryIdentifiers?: { identifier: string }[] } | undefined) =>
      (v?.industryIdentifiers || []).some((id) => normaliseIsbn(id.identifier) === isbn));
  if (vol) {
    out.source.push('google-books');
    out.title = [vol.title, vol.subtitle].filter(Boolean).join(' – ');
    out.author = (vol.authors || []).join(', ');
    out.publisher = vol.publisher || '';
    out.subjects.push(...(vol.categories || []));
  }

  const ol = openLibrary?.[`ISBN:${isbn}`];
  if (ol) {
    out.source.push('open-library');
    out.title ||= [ol.title, ol.subtitle].filter(Boolean).join(' – ');
    out.author ||= (ol.authors || []).map((a: { name: string }) => a.name).join(', ');
    out.publisher ||= ol.publishers?.[0]?.name || '';
    out.subjects.push(...(ol.subjects || []).map((s: { name: string }) => s.name));
  }
  return out;
}

function isBase64(s: string) {
  return /^[A-Za-z0-9+/]+={0,2}$/.test(s.slice(0, 2000)) && /^[A-Za-z0-9+/]*={0,2}$/.test(s.slice(-2000));
}
