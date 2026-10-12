import { useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { Delete02Icon, Rotate01Icon } from '@hugeicons/core-free-icons';
import { useT } from '../../i18n/index.jsx';
import { loadOpenCV } from '../../lib/opencv.js';
import {
  fileToCanvas, detectCorners, defaultCorners, rotate90, flatten, enhance, makeCanvas, UnreadableImageError,
} from '../../lib/imageProcessing.js';

const DISPLAY_MAX = 1100; // the photo shown on screen (and used for the live preview)
const HIT_PX = 22;        // tap area radius in screen pixels: a 44x44 target
const DOT_PX = 11;        // visible handle radius in screen pixels
const EDGE = 0.015;       // a found corner this close to the photo's edge means the book is cut off

// True when a found corner sits on the photo's edge: part of the book is probably outside the shot.
function looksCutOff(corners, w, h) {
  return corners.some((p) => p.x < w * EDGE || p.y < h * EDGE || p.x > w * (1 - EDGE) || p.y > h * (1 - EDGE));
}

// Straighten & crop: shows the photo with 4 draggable corners.
// Either a new `file` (corners are detected), or `edit` = { source, corners, initial } to adjust
// an earlier crop of the same photo (with its rotation and corners).
// onDone(flatCanvas, { source, corners, initial }) gets the full-resolution, flattened, lightly
// enhanced result, plus what's needed to edit it again later.
// The flow's bottom bar holds Done: it calls ref.current.confirm(), and onStatus(status)
// tells it when the screen is ready or busy.
// onRemove (optional): delete this photo and go back to the photo step.
export default function CropScreen({ ref, file, edit, onCancel, onDone, onStatus, onRemove }) {
  const t = useT();
  const [status, setStatus] = useState('loading'); // loading | ready | error | working
  useEffect(() => { onStatus?.(status); }, [status, onStatus]);
  const [error, setError] = useState(null);
  const [detected, setDetected] = useState(true);
  const [cutOff, setCutOff] = useState(false);
  const [state, setState] = useState(null);         // { source, display, scale, corners, initial }
  const cvRef = useRef(null);
  const svgRef = useRef(null);
  const dragging = useRef(null);                    // { index, dx, dy } while a corner is being dragged
  const [boxWidth, setBoxWidth] = useState(0);      // rendered photo width in screen pixels

  // Track the photo's on-screen size so handles can be sized and placed in screen pixels.
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBoxWidth(el.getBoundingClientRect().width));
    ro.observe(el);
    return () => ro.disconnect();
  }, [status]);

  // Load OpenCV + the photo, then detect the corners.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        if (edit) {
          // Adjusting an earlier crop: same photo, same rotation, the corners as they were.
          const cv = await loadOpenCV();
          if (cancelled) return;
          cvRef.current = cv;
          setup(edit.source, edit.corners);
          setState((s) => ({ ...s, initial: edit.initial || edit.corners }));
          setStatus('ready');
          return;
        }
        const [cv, source] = await Promise.all([loadOpenCV(), fileToCanvas(file)]);
        if (cancelled) return;
        cvRef.current = cv;
        const found = detectCorners(cv, source);
        setDetected(!!found);
        setCutOff(!!found && looksCutOff(found, source.width, source.height));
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

  // Dragging a corner (mouse, finger or pen).
  const toPhoto = (e) => {
    const r = svgRef.current.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * state.source.width;
    const y = ((e.clientY - r.top) / r.height) * state.source.height;
    return { x: Math.min(state.source.width, Math.max(0, x)), y: Math.min(state.source.height, Math.max(0, y)) };
  };
  const onPointerDown = (i) => (e) => {
    e.preventDefault();
    // Remember where on the handle the finger landed, so the corner moves with it (the handle may
    // sit a little inside the photo from the corner it controls).
    const p = toPhoto(e);
    const c = state.corners[i];
    dragging.current = { index: i, dx: p.x - c.x, dy: p.y - c.y };
    // Keep receiving moves even if the finger slides off the handle (best effort).
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not capturable: moves still reach the svg */ }
  };
  const onPointerMove = (e) => {
    const drag = dragging.current; // read now: the update below runs later, maybe after release
    if (drag == null) return;
    const f = toPhoto(e);
    const p = {
      x: Math.min(state.source.width, Math.max(0, f.x - drag.dx)),
      y: Math.min(state.source.height, Math.max(0, f.y - drag.dy)),
    };
    setState((s) => ({ ...s, corners: s.corners.map((c, k) => (k === drag.index ? p : c)) }));
  };
  const onPointerUp = () => { dragging.current = null; };
  // Keyboard: arrow keys nudge a focused corner.
  const onKeyDown = (i) => (e) => {
    const step = (e.shiftKey ? 20 : 4) / state.scale;
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!d) return;
    e.preventDefault();
    const clampX = (x) => Math.min(state.source.width, Math.max(0, x));
    const clampY = (y) => Math.min(state.source.height, Math.max(0, y));
    setState((s) => ({ ...s, corners: s.corners.map((c, k) => (k === i ? { x: clampX(c.x + d[0]), y: clampY(c.y + d[1]) } : c)) }));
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
      onDone(flat, { source: state.source, corners: state.corners, initial: state.initial });
    } catch {
      setError(t('add.errors.process'));
      setStatus('error');
    }
  };

  // Continue (from the bottom bar): ignore repeat presses while it's working.
  useImperativeHandle(ref, () => ({ confirm: () => { if (status === 'ready') useThis(); } }));

  const points = useMemo(() => state?.corners.map((p) => `${p.x},${p.y}`).join(' '), [state]);
  const working = status === 'working';
  // Screen pixels -> photo units. Handles are drawn at a fixed screen size and always kept fully
  // inside the photo (tap area included), even when the book's corner is right at its edge.
  const unit = state && boxWidth ? state.source.width / boxWidth : (state ? Math.max(state.source.width, state.source.height) / 360 : 1);
  const hitR = HIT_PX * unit;
  const dotR = DOT_PX * unit;
  const handleAt = (p) => {
    const inset = Math.min(hitR, state.source.width / 2, state.source.height / 2);
    return {
      x: Math.min(state.source.width - inset, Math.max(inset, p.x)),
      y: Math.min(state.source.height - inset, Math.max(inset, p.y)),
    };
  };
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
    <div className={`crop${cutOff ? ' has-notice' : ''}`}>
      {cutOff ? (
        <div className="crop-retake" role="alert">
          <p>{t('add.crop.cutOff')}</p>
          <button type="button" className="link-btn" onClick={onCancel}>{t('add.crop.retake')}</button>
        </div>
      ) : (
        <p className="flow-note">{detected ? t('add.crop.hintDetected') : t('add.crop.hintManual')}</p>
      )}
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
            {state.corners.map((p, i) => {
              const h = handleAt(p);
              return (
                <g key={i}>
                  {/* 44x44px invisible touch target, smaller visible dot, both inside the photo */}
                  <circle
                    cx={h.x} cy={h.y} r={hitR}
                    className="crop-hit"
                    tabIndex={0}
                    role="slider"
                    aria-label={cornerNames[i]}
                    aria-valuetext={`${Math.round(p.x)}, ${Math.round(p.y)}`}
                    onPointerDown={onPointerDown(i)}
                    onKeyDown={onKeyDown(i)}
                    />
                  <circle cx={h.x} cy={h.y} r={dotR} className="crop-handle" />
                </g>
              );
            })}
          </svg>
        </div>
      </div>
      {/* Rotate and Reset side by side, then Delete; Continue is in the flow's bottom bar, like Next. */}
      <div className={`crop-secondary${onRemove ? ' has-remove' : ''}`}>
        <button type="button" className="btn-pill" onClick={rotate} disabled={working}>
          <HugeiconsIcon className="btn-icon" icon={Rotate01Icon} size={16} strokeWidth={1.6} absoluteStrokeWidth aria-hidden="true" />
          {t('add.crop.rotate')}
        </button>
        <button type="button" className="btn-pill" onClick={reset} disabled={working}>{t('add.crop.reset')}</button>
        {onRemove && (
          <button type="button" className="btn-pill crop-remove" onClick={onRemove} disabled={working} aria-label={t('add.photo.remove')}>
            <HugeiconsIcon className="btn-icon" icon={Delete02Icon} size={18} strokeWidth={1.6} absoluteStrokeWidth aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}
