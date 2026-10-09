import { useEffect, useMemo, useRef, useState } from 'react';
import { useT } from '../../i18n/index.jsx';
import { loadOpenCV } from '../../lib/opencv.js';
import {
  fileToCanvas, detectCorners, defaultCorners, rotate90, flatten, enhance, makeCanvas, UnreadableImageError,
} from '../../lib/imageProcessing.js';

const DISPLAY_MAX = 1100; // the photo shown on screen (and used for the live preview)

// Straighten & crop: shows the photo with 4 draggable corners and a live flattened preview.
// onDone(flatCanvas) gets the full-resolution, flattened, lightly enhanced result.
export default function CropScreen({ file, onCancel, onDone }) {
  const t = useT();
  const [status, setStatus] = useState('loading'); // loading | ready | error | working
  const [error, setError] = useState(null);
  const [detected, setDetected] = useState(true);
  const [state, setState] = useState(null);         // { source, display, scale, corners, initial }
  const cvRef = useRef(null);
  const previewRef = useRef(null);
  const svgRef = useRef(null);
  const dragging = useRef(null);

  // Load OpenCV + the photo, then detect the corners.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [cv, source] = await Promise.all([loadOpenCV(), fileToCanvas(file)]);
        if (cancelled) return;
        cvRef.current = cv;
        const found = detectCorners(cv, source);
        setDetected(!!found);
        setup(source, found || defaultCorners(source));
        setStatus('ready');
      } catch (e) {
        if (cancelled) return;
        setError(e instanceof UnreadableImageError ? (e.isHeic ? t('add.errors.heic') : t('add.errors.unreadable')) : t('add.errors.tools'));
        setStatus('error');
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file]);

  function setup(source, corners) {
    const scale = Math.min(1, DISPLAY_MAX / Math.max(source.width, source.height));
    const display = makeCanvas(source.width * scale, source.height * scale);
    display.getContext('2d').drawImage(source, 0, 0, display.width, display.height);
    setState({ source, display, displayUrl: display.toDataURL('image/jpeg', 0.85), scale, corners, initial: corners });
  }

  // Live preview of the flattened result (from the smaller display copy, so it's fast).
  useEffect(() => {
    if (!state || !cvRef.current || !previewRef.current) return;
    const raf = requestAnimationFrame(() => {
      try {
        const small = state.corners.map((p) => ({ x: p.x * state.scale, y: p.y * state.scale }));
        const flat = flatten(cvRef.current, state.display, small, { maxLong: 420 });
        const out = previewRef.current;
        out.width = flat.width; out.height = flat.height;
        out.getContext('2d').drawImage(flat, 0, 0);
      } catch { /* a momentarily odd shape while dragging: keep the last preview */ }
    });
    return () => cancelAnimationFrame(raf);
  }, [state]);

  // Dragging a corner (mouse, finger or pen).
  const toPhoto = (e) => {
    const r = svgRef.current.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * state.source.width;
    const y = ((e.clientY - r.top) / r.height) * state.source.height;
    return { x: Math.min(state.source.width, Math.max(0, x)), y: Math.min(state.source.height, Math.max(0, y)) };
  };
  const onPointerDown = (i) => (e) => {
    e.preventDefault();
    dragging.current = i;
    // Keep receiving moves even if the finger slides off the handle (best effort).
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not capturable: moves still reach the svg */ }
  };
  const onPointerMove = (e) => {
    const index = dragging.current; // read now: the update below runs later, maybe after release
    if (index == null) return;
    const p = toPhoto(e);
    setState((s) => ({ ...s, corners: s.corners.map((c, k) => (k === index ? p : c)) }));
  };
  const onPointerUp = () => { dragging.current = null; };
  // Keyboard: arrow keys nudge a focused corner.
  const onKeyDown = (i) => (e) => {
    const step = (e.shiftKey ? 20 : 4) / state.scale;
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!d) return;
    e.preventDefault();
    setState((s) => ({ ...s, corners: s.corners.map((c, k) => (k === i ? { x: c.x + d[0], y: c.y + d[1] } : c)) }));
  };

  const rotate = () => {
    const { canvas, corners } = rotate90(state.source, state.corners);
    const initial = rotate90(state.source, state.initial).corners;
    setup(canvas, corners);
    setState((s) => ({ ...s, initial }));
  };
  const reset = () => setState((s) => ({ ...s, corners: s.initial }));

  const useThis = async () => {
    setStatus('working');
    // Let the "working" state paint before the heavy lifting.
    await new Promise((r) => setTimeout(r, 30));
    try {
      const cv = cvRef.current;
      const flat = enhance(cv, flatten(cv, state.source, state.corners));
      onDone(flat);
    } catch {
      setError(t('add.errors.process'));
      setStatus('error');
    }
  };

  const points = useMemo(() => state?.corners.map((p) => `${p.x},${p.y}`).join(' '), [state]);
  const handleR = state ? Math.max(state.source.width, state.source.height) * 0.028 : 0;
  const cornerNames = [t('add.crop.tl'), t('add.crop.tr'), t('add.crop.br'), t('add.crop.bl')];

  if (status === 'loading') {
    return <div className="flow-center"><div className="spinner" aria-hidden="true" /><p className="flow-note">{t('add.crop.preparing')}</p></div>;
  }
  if (status === 'error') {
    return (
      <div className="flow-center">
        <p className="flow-error" role="alert">{error}</p>
        <button type="button" className="btn-pill" onClick={onCancel}>{t('add.crop.choseAnother')}</button>
      </div>
    );
  }

  return (
    <div className="crop">
      <p className="flow-note">{detected ? t('add.crop.hintDetected') : t('add.crop.hintManual')}</p>
      <div className="crop-stage">
        {/* Box sized to the photo's exact shape (never letterboxed), so the draggable corners
            line up with the picture: as wide as fits, but never taller than --crop-max-h. */}
        <div
          className="crop-photo"
          style={{
            aspectRatio: `${state.source.width} / ${state.source.height}`,
            width: `min(100%, calc(var(--crop-max-h) * ${state.source.width / state.source.height}))`,
          }}
        >
          <img src={state.displayUrl} alt="" draggable={false} />
          <svg
            ref={svgRef}
            viewBox={`0 0 ${state.source.width} ${state.source.height}`}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
          >
            <polygon points={points} className="crop-shape" />
            {state.corners.map((p, i) => (
              <g key={i}>
                {/* Big invisible touch target, small visible dot */}
                <circle
                  cx={p.x} cy={p.y} r={handleR * 2.2}
                  className="crop-hit"
                  tabIndex={0}
                  role="slider"
                  aria-label={cornerNames[i]}
                  aria-valuetext={`${Math.round(p.x)}, ${Math.round(p.y)}`}
                  onPointerDown={onPointerDown(i)}
                  onKeyDown={onKeyDown(i)}
                />
                <circle cx={p.x} cy={p.y} r={handleR} className="crop-handle" />
              </g>
            ))}
          </svg>
        </div>
      </div>
      {/* Small live preview next to the buttons, so everything stays on screen on phones. */}
      <div className="crop-bottom">
        <figure className="crop-preview">
          <canvas ref={previewRef} aria-label={t('add.crop.preview')} />
          <figcaption>{t('add.crop.preview')}</figcaption>
        </figure>
        <div className="crop-actions">
          <button type="button" className="btn-pill" onClick={rotate} disabled={status === 'working'}>↻ {t('add.crop.rotate')}</button>
          <button type="button" className="btn-pill" onClick={reset} disabled={status === 'working'}>{t('add.crop.reset')}</button>
          <button type="button" className="btn-pill btn-primary" onClick={useThis} disabled={status === 'working'}>
            {status === 'working' ? t('add.crop.working') : t('add.crop.useThis')}
          </button>
        </div>
      </div>
    </div>
  );
}
