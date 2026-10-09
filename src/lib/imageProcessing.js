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
  const edges = new cv.Mat();
  const kernel = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(5, 5));
  const candidates = [];
  let edgeMap = null;   // thin edges, widened by 2px: used to check that a shape's sides are real edges
  let narrowMap = null; // widened by 1px only: used to snap sides exactly onto an edge
  try {
    cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);
    cv.GaussianBlur(gray, gray, new cv.Size(5, 5), 0);

    // Ways to separate the book from a plain surface: colour difference from the surface
    // (sampled along the photo's border), edges, and brightness.
    const attempts = [
      { solid: true, run: () => backgroundDifference(cv, src, work) },
      { solid: false, run: () => { cv.Canny(gray, work, 30, 90); cv.dilate(work, work, kernel, new cv.Point(-1, -1), 2); } },
      { solid: true, run: () => { cv.threshold(gray, work, 0, 255, cv.THRESH_BINARY + cv.THRESH_OTSU); cv.morphologyEx(work, work, cv.MORPH_CLOSE, kernel); } },
      { solid: true, run: () => { cv.threshold(gray, work, 0, 255, cv.THRESH_BINARY_INV + cv.THRESH_OTSU); cv.morphologyEx(work, work, cv.MORPH_CLOSE, kernel); } },
    ];
    for (const [method, { solid, run }] of attempts.entries()) {
      run();
      const contours = new cv.MatVector();
      const hierarchy = new cv.Mat();
      cv.findContours(work, contours, hierarchy, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE);
      for (let i = 0; i < contours.size(); i++) {
        const c = contours.get(i);
        // Measure the area inside the outline's convex hull: an edge outline with small gaps
        // (common with pale covers on light tables) has almost no "filled" area of its own.
        const hull = new cv.Mat();
        cv.convexHull(c, hull);
        const area = cv.contourArea(hull);
        if (area < imageArea * 0.15 || area > imageArea * 0.98) { hull.delete(); c.delete(); continue; }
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
        // Rectangularity: for solid shapes, how much of the quad the shape itself fills (a real
        // test); for edge outlines only the hull can be measured.
        const filled = solid ? cv.contourArea(c) : area;
        candidates.push({ quad: orderCorners(quad), area, fill: filled / Math.max(1, quadArea(quad)), method });
        hull.delete(); approx.delete(); c.delete();
      }
      contours.delete(); hierarchy.delete();
    }

    // Straight-line shapes: a book's sides are long straight edges, even against a busy
    // background (floor, furniture, a hand or leg touching it) where outlines merge.
    // Best effort: if this part fails, the shapes found above still count.
    try {
      cv.Canny(gray, edges, 25, 75);
      candidates.push(...lineQuads(cv, edges, small.width, small.height));
      const wide = new cv.Mat();
      const k5 = cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(5, 5));
      cv.dilate(edges, wide, k5);
      edgeMap = { data: wide.data.slice(), w: wide.cols, h: wide.rows };
      const k3 = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(3, 3));
      cv.dilate(edges, wide, k3);
      narrowMap = { data: wide.data.slice(), w: wide.cols, h: wide.rows };
      wide.delete(); k5.delete(); k3.delete();
    } catch { /* keep the other candidates */ }
  } finally {
    src.delete(); gray.delete(); work.delete(); edges.delete(); kernel.delete();
  }

  // Prefer big, rectangle-like shapes whose sides look like a book (aspect 1:1 … 1:2.2),
  // whose corners are roughly square (a book seen at a slant still has ~90° corners), and that
  // aren't hugging the photo's own border (that's usually the table or the frame, not the book).
  const margin = Math.max(small.width, small.height) * 0.012;
  const onBorder = (p) => p.x < margin || p.y < margin || p.x > small.width - margin || p.y > small.height - margin;
  const measure = (c) => {
    const [tl, tr, br, bl] = c.quad;
    const w = (dist(tl, tr) + dist(bl, br)) / 2, h = (dist(tl, bl) + dist(tr, br)) / 2;
    const aspect = Math.max(w, h) / Math.max(1, Math.min(w, h));
    const bookish = aspect >= 1 && aspect <= 2.2 ? 1 : 0.6;
    const borderCorners = c.quad.filter(onBorder).length;
    const framed = borderCorners >= 2 ? 0.25 : borderCorners === 1 ? 0.7 : 1;
    const sides = sideSupport(edgeMap, c.quad);
    return { ...c, bookish, framed, sides, minSide: Math.min(...sides), meanSide: sides.reduce((a, b) => a + b, 0) / 4 };
  };
  const raw = candidates.filter((c) => c.fill > 0.85 && cornerAnglesOk(c.quad)).map(measure);
  // Shapes are often a few pixels off the real edge (blurred masks, thickened outlines, a faint
  // stretch of edge): nudge each side of the most promising ones onto the edge it follows.
  // All shapes from the colour / brightness / outline masks (only a handful, and often just a few
  // pixels off), plus the 60 best line shapes (there can be hundreds on a floor full of lines).
  const promising = [
    ...raw.filter((c) => c.method !== LINE_METHOD),
    ...raw
      .filter((c) => c.method === LINE_METHOD && c.minSide >= 0.4 && c.meanSide >= 0.55)
      .sort((a, b) => b.area * b.meanSide - a.area * a.meanSide)
      .slice(0, 60),
  ];
  const reach = Math.max(small.width, small.height) * 0.012;
  const snapped = !narrowMap ? [] : promising
    .map((c) => {
      const quad = snapToEdges(narrowMap, c.quad, reach);
      return quad && cornerAnglesOk(quad) ? measure({ ...c, quad, area: quadArea(quad) }) : null;
    })
    .filter(Boolean);
  const shaped = [...raw, ...snapped];

  // First choice: shapes whose four sides all run along real edges in the photo. A side that
  // cuts across the floor, a hand or a leg has little edge under it, so it can't win. Among
  // those, the biggest well-outlined shape is the book (the cover's own pictures and text
  // make smaller rectangles inside it).
  // Each side must also separate two different-looking areas (the cover inside, the surface
  // outside): a line on the floor or table has the same surface on both sides.
  const pixels = small.getContext('2d').getImageData(0, 0, small.width, small.height);
  const outlined = shaped
    .filter((c) => c.minSide >= 0.6 && c.meanSide >= 0.75 && c.area >= imageArea * 0.12)
    .map((c) => {
      const contrast = Math.min(...sideContrast(pixels, c.quad));
      // Clearer sides count more, gradually: a shape whose weakest side barely separates two areas
      // (a floorboard seam, a line of text) loses to a slightly smaller one with crisp sides.
      const separated = contrast / (contrast + 25);
      return { ...c, contrast, score: (c.area / imageArea) * c.meanSide ** 2 * separated * c.bookish * c.framed };
    })
    .sort((a, b) => b.score - a.score);

  // Fallback (e.g. a pale cover on a pale table, where edges are faint): the shape-only scoring.
  // The surface-colour method (0) is the most reliable on a plain surface: prefer its shape
  // when it's a clean rectangle.
  const fallback = shaped
    .filter((c) => c.method !== LINE_METHOD)
    .map((c) => {
      const preferred = c.method === 0 && c.fill > 0.93 ? 1.5 : 1;
      return { ...c, score: (c.area / imageArea) * Math.min(1, c.fill) * c.bookish * c.framed * preferred };
    })
    .sort((a, b) => b.score - a.score);

  const best = outlined[0] || fallback[0];
  if (!best) return null;
  return best.quad.map((p) => ({ x: p.x / scale, y: p.y / scale }));
}

const LINE_METHOD = 9;

// How much of each side of the quad lies on an edge (0…1 per side, ends skipped: corners are
// often rounded or worn).
function sideSupport(map, q) {
  if (!map) return [0, 0, 0, 0];
  return [0, 1, 2, 3].map((i) => {
    const a = q[i], b = q[(i + 1) % 4];
    const n = Math.max(12, Math.round(dist(a, b) / 4));
    let hit = 0, total = 0;
    for (let k = 0; k <= n; k++) {
      const t = 0.08 + (0.84 * k) / n;
      const x = Math.round(a.x + (b.x - a.x) * t), y = Math.round(a.y + (b.y - a.y) * t);
      if (x < 0 || y < 0 || x >= map.w || y >= map.h) { total++; continue; }
      total++;
      if (map.data[y * map.w + x]) hit++;
    }
    return total ? hit / total : 0;
  });
}

// Moves each side of the quad (each end separately, up to `reach` pixels along the side's
// normal) to where it lies most on edges, then rebuilds the corners from the 4 new sides.
function snapToEdges(map, q, reach) {
  const r = Math.max(2, Math.round(reach));
  const coarse = Math.max(1, Math.round(r / 5));
  const sides = [0, 1, 2, 3].map((i) => {
    const a = q[i], b = q[(i + 1) % 4];
    const len = dist(a, b) || 1;
    const nx = -(b.y - a.y) / len, ny = (b.x - a.x) / len;
    const seg = (s0, s1) => [{ x: a.x + nx * s0, y: a.y + ny * s0 }, { x: b.x + nx * s1, y: b.y + ny * s1 }];
    const support = (s0, s1) => { const [p, t] = seg(s0, s1); return lineSupport(map, p, t); };
    let best = { s0: 0, s1: 0, v: support(0, 0) };
    for (let s0 = -r; s0 <= r; s0 += coarse) for (let s1 = -r; s1 <= r; s1 += coarse) {
      const v = support(s0, s1); if (v > best.v) best = { s0, s1, v };
    }
    for (let s0 = best.s0 - coarse; s0 <= best.s0 + coarse; s0++) for (let s1 = best.s1 - coarse; s1 <= best.s1 + coarse; s1++) {
      const v = support(s0, s1); if (v > best.v) best = { s0, s1, v };
    }
    const [p, t] = seg(best.s0, best.s1);
    return { p, d: { x: t.x - p.x, y: t.y - p.y } };
  });
  const meet = (s, u) => {
    const den = s.d.x * u.d.y - s.d.y * u.d.x;
    if (Math.abs(den) < 1e-9) return null;
    const k = ((u.p.x - s.p.x) * u.d.y - (u.p.y - s.p.y) * u.d.x) / den;
    return { x: s.p.x + s.d.x * k, y: s.p.y + s.d.y * k };
  };
  // Corner i is where side i-1 (ending at it) meets side i (starting at it).
  const corners = [0, 1, 2, 3].map((i) => meet(sides[(i + 3) % 4], sides[i]));
  if (corners.some((c, i) => !c || dist(c, q[i]) > reach * 3)) return null;
  return corners.map((c) => ({ x: Math.min(map.w, Math.max(0, c.x)), y: Math.min(map.h, Math.max(0, c.y)) }));
}

// Fraction of points along a→b (ends skipped) that lie on an edge.
function lineSupport(map, a, b) {
  const n = Math.max(12, Math.round(dist(a, b) / 6));
  let hit = 0;
  for (let k = 0; k <= n; k++) {
    const t = 0.08 + (0.84 * k) / n;
    const x = Math.round(a.x + (b.x - a.x) * t), y = Math.round(a.y + (b.y - a.y) * t);
    if (x >= 0 && y >= 0 && x < map.w && y < map.h && map.data[y * map.w + x]) hit++;
  }
  return hit / (n + 1);
}

// For each side: how different the strip just inside it looks from the strip just outside it.
// Each side is cut into 6 stretches; for each, the average colour of a band inside (about 1–3%
// of the photo in) is compared with a band outside. Averaging over bands means busy texture
// (lines of text, wood grain) counts as its overall colour, so a "side" running along a line of
// text or a floorboard seam, with the same thing on both sides, scores low. Returns the median
// stretch per side (RGB difference averaged per channel, 0…255).
function sideContrast(img, q) {
  const { data, width: w, height: h } = img;
  const cx = q.reduce((s, p) => s + p.x, 0) / 4, cy = q.reduce((s, p) => s + p.y, 0) / 4;
  const unit = Math.min(w, h);
  const offsets = [0.008, 0.016, 0.024, 0.032].map((f) => Math.max(2, unit * f));
  return [0, 1, 2, 3].map((s) => {
    const a = q[s], b = q[(s + 1) % 4];
    const len = dist(a, b) || 1;
    let nx = -(b.y - a.y) / len, ny = (b.x - a.x) / len;
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    if ((cx - mx) * nx + (cy - my) * ny < 0) { nx = -nx; ny = -ny; } // point the normal inwards
    const stretches = [];
    for (let seg = 0; seg < 6; seg++) {
      const sum = { in: [0, 0, 0, 0], out: [0, 0, 0, 0] };
      for (let k = 0; k < 8; k++) {
        const t = 0.1 + (0.8 * (seg * 8 + k + 0.5)) / 48;
        const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
        for (const d of offsets) {
          for (const [side, sign] of [['in', 1], ['out', -1]]) {
            const xi = Math.round(x + nx * d * sign), yi = Math.round(y + ny * d * sign);
            if (xi < 0 || yi < 0 || xi >= w || yi >= h) continue;
            const i = (yi * w + xi) * 4, acc = sum[side];
            acc[0] += data[i]; acc[1] += data[i + 1]; acc[2] += data[i + 2]; acc[3]++;
          }
        }
      }
      // Too little outside the photo: the book reaches the border here, so no verdict.
      if (sum.in[3] < 8 || sum.out[3] < 8) continue;
      const mean = (acc) => acc.slice(0, 3).map((v) => v / acc[3]);
      const mi = mean(sum.in), mo = mean(sum.out);
      stretches.push((Math.abs(mi[0] - mo[0]) + Math.abs(mi[1] - mo[1]) + Math.abs(mi[2] - mo[2])) / 3);
    }
    if (stretches.length < 2) return 255;
    stretches.sort((p, r) => p - r);
    return stretches[stretches.length >> 1];
  });
}

// Candidate quads from straight lines: find long lines, merge the pieces of each one, then
// try every pair of "top/bottom" lines with every pair of "left/right" lines.
function lineQuads(cv, edges, w, h) {
  const lines = new cv.Mat();
  const minSide = Math.min(w, h);
  cv.HoughLinesP(edges, lines, 1, Math.PI / 180, 50, minSide * 0.12, minSide * 0.02);
  const diag = Math.hypot(w, h);
  const groups = { h: [], v: [] };
  const segs = [];
  for (let i = 0; i < lines.rows; i++) {
    const [x1, y1, x2, y2] = lines.data32S.slice(i * 4, i * 4 + 4);
    segs.push({ x1, y1, x2, y2, len: Math.hypot(x2 - x1, y2 - y1) });
  }
  lines.delete();
  segs.sort((a, b) => b.len - a.len);
  for (const s of segs) {
    let ang = Math.atan2(s.y2 - s.y1, s.x2 - s.x1);
    if (ang < 0) ang += Math.PI;
    if (ang >= Math.PI) ang -= Math.PI;
    const deg = (ang * 180) / Math.PI;
    const kind = deg < 35 || deg > 145 ? 'h' : deg > 55 && deg < 125 ? 'v' : null;
    if (!kind) continue;
    const dx = Math.cos(ang), dy = Math.sin(ang);
    const rho = -dy * s.x1 + dx * s.y1; // distance along the line's normal
    const near = groups[kind].find((g) => {
      let d = Math.abs(g.ang - ang); d = Math.min(d, Math.PI - d);
      return d < (4 * Math.PI) / 180 && Math.abs(g.rho - rho) < diag * 0.015;
    });
    if (near) near.len += s.len;
    else groups[kind].push({ ang, rho, len: s.len, p: { x: s.x1, y: s.y1 }, d: { x: dx, y: dy } });
  }
  // Keep plenty: on a floor or table full of lines, the book's own edges aren't always the longest.
  const top = (list) => list.sort((a, b) => b.len - a.len).slice(0, 24);
  const H = top(groups.h), V = top(groups.v);
  const meet = (a, b) => {
    const den = a.d.x * b.d.y - a.d.y * b.d.x;
    if (Math.abs(den) < 1e-6) return null;
    const t = ((b.p.x - a.p.x) * b.d.y - (b.p.y - a.p.y) * b.d.x) / den;
    return { x: a.p.x + a.d.x * t, y: a.p.y + a.d.y * t };
  };
  const out = [];
  const slack = minSide * 0.02;
  const inside = (p) => p && p.x > -slack && p.y > -slack && p.x < w + slack && p.y < h + slack;
  for (let i = 0; i < H.length; i++) for (let j = i + 1; j < H.length; j++) {
    for (let k = 0; k < V.length; k++) for (let l = k + 1; l < V.length; l++) {
      const pts = [meet(H[i], V[k]), meet(H[i], V[l]), meet(H[j], V[k]), meet(H[j], V[l])];
      if (!pts.every(inside)) continue;
      const quad = orderCorners(pts.map((p) => ({ x: Math.min(w, Math.max(0, p.x)), y: Math.min(h, Math.max(0, p.y)) })));
      const area = quadArea(quad);
      if (area < w * h * 0.12 || !cornerAnglesOk(quad)) continue;
      out.push({ quad, area, fill: 1, method: LINE_METHOD });
    }
  }
  return out;
}

// Mask of "everything that isn't the surface": the photo's border (≈4%) is assumed to be mostly
// table, so its median colour is the surface colour; pixels clearly different from it (in Lab,
// where differences match what we see) are the book. Robust to covers with strong inner edges.
function backgroundDifference(cv, src, out) {
  const rgb = new cv.Mat();
  const lab = new cv.Mat();
  cv.cvtColor(src, rgb, cv.COLOR_RGBA2RGB);
  cv.GaussianBlur(rgb, rgb, new cv.Size(5, 5), 0);
  cv.cvtColor(rgb, lab, cv.COLOR_RGB2Lab);
  const w = lab.cols, h = lab.rows, d = lab.data, b = Math.max(2, Math.round(Math.min(w, h) * 0.04));
  const samples = [[], [], []];
  const take = (x, y) => { const i = (y * w + x) * 3; samples[0].push(d[i]); samples[1].push(d[i + 1]); samples[2].push(d[i + 2]); };
  for (let x = 0; x < w; x += 2) for (let y = 0; y < b; y += 2) { take(x, y); take(x, h - 1 - y); }
  for (let y = b; y < h - b; y += 2) for (let x = 0; x < b; x += 2) { take(x, y); take(w - 1 - x, y); }
  const median = (a) => { a.sort((p, q) => p - q); return a[a.length >> 1]; };
  const bg = samples.map(median);
  // Distance from the surface colour, scaled to 0–255, then Otsu picks the split.
  const dist = new cv.Mat(h, w, cv.CV_8UC1);
  const dd = dist.data;
  for (let p = 0, i = 0; p < w * h; p++, i += 3) {
    const dl = d[i] - bg[0], da = d[i + 1] - bg[1], db = d[i + 2] - bg[2];
    dd[p] = Math.min(255, Math.sqrt(dl * dl * 0.5 + da * da * 2 + db * db * 2) * 2);
  }
  cv.threshold(dist, out, 0, 255, cv.THRESH_BINARY + cv.THRESH_OTSU);
  const k = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(7, 7));
  cv.morphologyEx(out, out, cv.MORPH_CLOSE, k);
  cv.morphologyEx(out, out, cv.MORPH_OPEN, k);
  rgb.delete(); lab.delete(); dist.delete(); k.delete();
}

// Every corner between 55° and 125°: rules out slivers and odd shapes that aren't a book.
function cornerAnglesOk(q) {
  for (let i = 0; i < 4; i++) {
    const p = q[i], a = q[(i + 3) % 4], b = q[(i + 1) % 4];
    const v1 = { x: a.x - p.x, y: a.y - p.y }, v2 = { x: b.x - p.x, y: b.y - p.y };
    const cos = (v1.x * v2.x + v1.y * v2.y) / (Math.hypot(v1.x, v1.y) * Math.hypot(v2.x, v2.y) || 1);
    const deg = (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
    if (deg < 55 || deg > 125) return false;
  }
  return true;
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
