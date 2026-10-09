import { supabase } from './supabase.js';
import { resize } from './imageProcessing.js';
import { readBackText } from './ocr.js';

// Reads the back-cover text on the phone (so the AI never has to copy it), then sends the photos
// and those text lines to the read-book Edge Function, which reads the details with AI and says
// which lines are the summary.
// Resolves to { status: 'ok', details } | { status: 'failed', reason }, never throws.
// reason: 'unreadable' | 'rate_limited' | 'offline' | 'error'
export async function readBook({ front, back }) {
  try {
    const body = { front: await toBase64(front, 1600) };
    if (back) {
      body.back = await toBase64(back, 1600);
      const lines = await readBackText(back);
      if (lines.length) body.lines = lines;
    }
    const { data, error } = await supabase.functions.invoke('read-book', { body });
    if (error) {
      const status = error.context?.status;
      console.warn('Reading the book failed:', status || error.message);
      if (status === 429) return { status: 'failed', reason: 'rate_limited' };
      if (!navigator.onLine) return { status: 'failed', reason: 'offline' };
      return { status: 'failed', reason: 'error' };
    }
    if (data?.status === 'ok' && data.details) return { status: 'ok', details: data.details };
    return { status: 'failed', reason: 'unreadable' };
  } catch {
    return { status: 'failed', reason: navigator.onLine ? 'error' : 'offline' };
  }
}

async function toBase64(canvas, longSide) {
  const small = Math.max(canvas.width, canvas.height) > longSide ? resize(canvas, { longSide }) : canvas;
  const blob = await new Promise((r) => small.toBlob(r, 'image/jpeg', 0.85));
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
