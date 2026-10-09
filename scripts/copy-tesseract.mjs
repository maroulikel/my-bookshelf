// Copies the text-recognition files (tesseract.js worker, engine, Greek + English data) from
// node_modules into public/tesseract/, so the app serves them itself instead of a CDN.
// Runs before `npm run dev` and `npm run build`. public/tesseract/ is git-ignored.
import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'public', 'tesseract');
mkdirSync(out, { recursive: true });
const files = [
  ['node_modules/tesseract.js/dist/worker.min.js', 'worker.min.js'],
  // Text-recognition-only (LSTM) engines; tesseract.js picks the fastest the device supports.
  ['node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js', 'tesseract-core-lstm.wasm.js'],
  ['node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js'],
  ['node_modules/tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js', 'tesseract-core-relaxedsimd-lstm.wasm.js'],
  // Compact ("best_int") language data.
  ['node_modules/@tesseract.js-data/ell/4.0.0_best_int/ell.traineddata.gz', 'ell.traineddata.gz'],
  ['node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz', 'eng.traineddata.gz'],
];
for (const [from, to] of files) copyFileSync(join(root, from), join(out, to));
console.log(`Copied ${files.length} text-recognition files to public/tesseract/`);
