// Photo → flat, front-on book cover, all in the browser.
// Corners are handled in "photo pixels" of the working canvas: [{x, y}] × 4, ordered TL, TR, BR, BL.

const WORK_MAX = 3000;    // working resolution (long side) — enough for a 2400px back cover
const DETECT_MAX = 900;   // detection runs on a smaller copy (fast, and less noisy)

export class UnreadableImageError extends Error {
  constructor(isHeic) { super(isHeic ? 'heic' : 'unreadable'); this.isHeic = isHeic; }
}

// Decode a picked/taken photo, applying its EXIF orientation (phones store photos sideways
// and record the rotation in EXIF). Returns a canvas at most WORK_MAX on the long side.
export async function fileToCanvas(file) {
  const isHeic = /hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name || '');
  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    // Some browsers can't decode via createImageBitmap but can via <img> (which also honours EXIF).
    try {
      bitmap = await new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
        img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('decode')); };
        img.src = url;
      });
    } catch {
      throw new UnreadableImageError(isHeic);
    }
  }
  const w = bitmap.width, h = bitmap.height;
  if (!w || !h) throw new UnreadableImageError(isHeic);
  const scale = Math.min(1, WORK_MAX / Math.max(w, h));
  const canvas = makeCanvas(Math.round(w * scale), Math.round(h * scale));
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  return canvas;
}

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

// Rotate a canvas 90° clockwise, and its corners with it.
export function rotate90(canvas, corners) {
  const out = makeCanvas(canvas.height, canvas.width);
  const ctx = out.getContext('2d');
  ctx.translate(out.width, 0);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(canvas, 0, 0);
  // (x, y) → (H - y, x); after rotating, re-order so they're TL, TR, BR, BL again.
  const rotated = corners.map((p) => ({ x: canvas.height - p.y, y: p.x }));
  return { canvas: out, corners: orderCorners(rotated) };
}

// Starting corners when detection fails: just inside the photo's edges.
export function defaultCorners(canvas, inset = 0.04) {
  const w = canvas.width, h = canvas.height;
  return [
    { x: w * inset, y: h * inset }, { x: w * (1 - inset), y: h * inset },
    { x: w * (1 - inset), y: h * (1 - inset) }, { x: w * inset, y: h * (1 - inset) },
  ];
}

export function orderCorners(points) {
  // TL has the smallest x+y, BR the largest; TR the smallest y−x, BL the largest.
  const bySum = [...points].sort((a, b) => (a.x + a.y) - (b.x + b.y));
  const byDiff = [...points].sort((a, b) => (a.y - a.x) - (b.y - b.x));
  return [bySum[0], byDiff[0], bySum[3], byDiff[3]];
}

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// Find the book's 4 corners. Returns corners in canvas pixels, or null if nothing convincing.
export function detectCorners(cv, canvas) {
  const scale = Math.min(1, DETECT_MAX / Math.max(canvas.width, canvas.height));
  const small = makeCanvas(canvas.width * scale, canvas.height * scale);
  small.getContext('2d').drawImage(canvas, 0, 0, small.width, small.height);
  const imageArea = small.width * small.height;

  const src = cv.imread(small);
  const gray = new cv.Mat();
  const work = new cv.Mat();
  const kernel = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(5, 5));
  const candidates = [];
  try {
    cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);
    cv.GaussianBlur(gray, gray, new cv.Size(5, 5), 0);

    // Two complementary ways to separate the book from a plain surface: edges, and brightness.
    const attempts = [
      () => { cv.Canny(gray, work, 30, 90); cv.dilate(work, work, kernel, new cv.Point(-1, -1), 2); },
      () => { cv.threshold(gray, work, 0, 255, cv.THRESH_BINARY + cv.THRESH_OTSU); cv.morphologyEx(work, work, cv.MORPH_CLOSE, kernel); },
      () => { cv.threshold(gray, work, 0, 255, cv.THRESH_BINARY_INV + cv.THRESH_OTSU); cv.morphologyEx(work, work, cv.MORPH_CLOSE, kernel); },
    ];
    for (const run of attempts) {
      run();
      const contours = new cv.MatVector();
      const hierarchy = new cv.Mat();
      cv.findContours(work, contours, hierarchy, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE);
      for (let i = 0; i < contours.size(); i++) {
        const c = contours.get(i);
        const area = cv.contourArea(c);
        if (area < imageArea * 0.15 || area > imageArea * 0.98) { c.delete(); continue; }
        const hull = new cv.Mat();
        cv.convexHull(c, hull);
        const approx = new cv.Mat();
        const peri = cv.arcLength(hull, true);
        let quad = null;
        for (const eps of [0.02, 0.03, 0.04, 0.05]) {
          cv.approxPolyDP(hull, approx, eps * peri, true);
          if (approx.rows === 4) {
            quad = [0, 1, 2, 3].map((k) => ({ x: approx.data32S[k * 2], y: approx.data32S[k * 2 + 1] }));
            break;
          }
        }
        if (!quad) {
          // Fall back to the tightest rotated rectangle around the shape.
          const rect = cv.minAreaRect(hull);
          quad = cv.RotatedRect.points(rect).map((p) => ({ x: p.x, y: p.y }));
        }
        candidates.push({ quad: orderCorners(quad), area, fill: area / Math.max(1, quadArea(quad)) });
        hull.delete(); approx.delete(); c.delete();
      }
      contours.delete(); hierarchy.delete();
    }
  } finally {
    src.delete(); gray.delete(); work.delete(); kernel.delete();
  }

  // Prefer big, rectangle-like shapes whose sides look like a book (aspect 1:1 … 1:2.2).
  const scored = candidates
    .filter((c) => c.fill > 0.85)
    .map((c) => {
      const [tl, tr, br, bl] = c.quad;
      const w = (dist(tl, tr) + dist(bl, br)) / 2, h = (dist(tl, bl) + dist(tr, br)) / 2;
      const aspect = Math.max(w, h) / Math.max(1, Math.min(w, h));
      const bookish = aspect >= 1 && aspect <= 2.2 ? 1 : 0.6;
      return { ...c, score: (c.area / imageArea) * c.fill * bookish };
    })
    .sort((a, b) => b.score - a.score);
  if (!scored.length) return null;
  return scored[0].quad.map((p) => ({ x: p.x / scale, y: p.y / scale }));
}

function quadArea(q) {
  let s = 0;
  for (let i = 0; i < 4; i++) { const a = q[i], b = q[(i + 1) % 4]; s += a.x * b.y - b.x * a.y; }
  return Math.abs(s) / 2;
}

// The flattened size the corners describe.
export function flatSize(corners) {
  const [tl, tr, br, bl] = corners;
  return {
    w: Math.max(dist(tl, tr), dist(bl, br)),
    h: Math.max(dist(tl, bl), dist(tr, br)),
  };
}

// Perspective-correct the quad to a flat rectangle, trimming `trim` (≈1%) inside each edge so
// no table or background shows. `maxLong` caps the output's long side (for fast previews).
export function flatten(cv, canvas, corners, { trim = 0.01, maxLong = Infinity } = {}) {
  let { w, h } = flatSize(corners);
  const s = Math.min(1, maxLong / Math.max(w, h));
  w = Math.max(2, Math.round(w * s)); h = Math.max(2, Math.round(h * s));
  const tx = w * trim, ty = h * trim;

  const src = cv.imread(canvas);
  const dst = new cv.Mat();
  const from = cv.matFromArray(4, 1, cv.CV_32FC2, corners.flatMap((p) => [p.x, p.y]));
  // Map the quad onto a slightly larger rectangle, then keep the middle: that trims the edges.
  const to = cv.matFromArray(4, 1, cv.CV_32FC2, [-tx, -ty, w + tx, -ty, w + tx, h + ty, -tx, h + ty]);
  const M = cv.getPerspectiveTransform(from, to);
  try {
    cv.warpPerspective(src, dst, M, new cv.Size(w, h), cv.INTER_CUBIC, cv.BORDER_REPLICATE);
    const out = makeCanvas(w, h);
    cv.imshow(out, dst);
    return out;
  } finally {
    src.delete(); dst.delete(); from.delete(); to.delete(); M.delete();
  }
}

// Mild automatic white balance (so white covers look white, not yellow from indoor light),
// then a light sharpen. Both deliberately subtle.
export function enhance(cv, canvas) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = img.data;

  // White patch: the 99.5th-percentile brightness per channel should be near white.
  const hist = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)];
  const step = Math.max(1, Math.floor(d.length / 4 / 200000)) * 4; // sample ≤200k pixels
  let n = 0;
  for (let i = 0; i < d.length; i += step) { hist[0][d[i]]++; hist[1][d[i + 1]]++; hist[2][d[i + 2]]++; n++; }
  const pct = (h) => { let acc = 0; const target = n * 0.995; for (let v = 0; v < 256; v++) { acc += h[v]; if (acc >= target) return Math.max(v, 1); } return 255; };
  const hi = [pct(hist[0]), pct(hist[1]), pct(hist[2])];
  const brightest = Math.max(...hi);
  // Only correct when the light parts are actually light (not a dark cover), and only halfway.
  if (brightest > 150) {
    const gain = hi.map((v) => 1 + ((brightest / v) - 1) * 0.5);
    const lut = gain.map((g) => { const t = new Uint8ClampedArray(256); for (let v = 0; v < 256; v++) t[v] = v * g; return t; });
    for (let i = 0; i < d.length; i += 4) { d[i] = lut[0][d[i]]; d[i + 1] = lut[1][d[i + 1]]; d[i + 2] = lut[2][d[i + 2]]; }
    ctx.putImageData(img, 0, 0);
  }

  // Light unsharp mask: 1.35 × image − 0.35 × blurred.
  const src = cv.imread(canvas);
  const blur = new cv.Mat();
  try {
    cv.GaussianBlur(src, blur, new cv.Size(0, 0), 1.2);
    cv.addWeighted(src, 1.35, blur, -0.35, 0, src);
    cv.imshow(canvas, src);
  } finally {
    src.delete(); blur.delete();
  }
  return canvas;
}

// High-quality downscale (step-down halving avoids the blur/aliasing of one big jump).
// Never upscales.
export function resize(canvas, { height, longSide }) {
  const target = height
    ? Math.min(1, height / canvas.height)
    : Math.min(1, longSide / Math.max(canvas.width, canvas.height));
  let cur = canvas;
  let w = canvas.width, h = canvas.height;
  const finalW = Math.round(w * target), finalH = Math.round(h * target);
  while (w / 2 > finalW && h / 2 > finalH) {
    w = Math.round(w / 2); h = Math.round(h / 2);
    const next = makeCanvas(w, h);
    const ctx = next.getContext('2d'); ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(cur, 0, 0, w, h);
    cur = next;
  }
  if (cur.width === finalW && cur.height === finalH) return cur;
  const out = makeCanvas(finalW, finalH);
  const ctx = out.getContext('2d'); ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(cur, 0, 0, finalW, finalH);
  return out;
}

export function toJpeg(canvas, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not encode the image.'))), 'image/jpeg', quality);
  });
}

// Final images for a book, from the flattened (and enhanced) result.
export async function coverImages(flat) {
  return { cover: await toJpeg(resize(flat, { height: 1200 }), 0.85) };
}
export async function backImages(flat) {
  return {
    back: await toJpeg(resize(flat, { longSide: 2400 }), 0.9),          // big: Phase 4 reads small text from it
    backDisplay: await toJpeg(resize(flat, { height: 1200 }), 0.85),    // for showing in the app
  };
}
