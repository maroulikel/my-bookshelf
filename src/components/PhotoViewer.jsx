import { useEffect, useRef } from 'react';
import { ArrowLeft01Icon, ArrowRight01Icon, Cancel01Icon } from '@hugeicons/core-free-icons';
import Button from './Button.jsx';
import { useT } from '../i18n/index.jsx';
import { dropPointerFocus } from '../lib/inputMode.js';

// A book's photos shown fullscreen over the book page. `photos` is [{ src, alt }], `index` the one shown
// (null = closed). With more than one photo: slide with a swipe, the arrow keys or the two buttons.
// Closes with the × button, Esc, or a tap on the photo.
export default function PhotoViewer({ photos, index, onIndex, onClose }) {
  const t = useT();
  const ref = useRef(null);
  const trackRef = useRef(null);
  const drag = useRef(null); // { x, y, dx, mode } while a finger is down
  const moved = useRef(false); // a swipe just ended: the click that follows must not close
  const open = index != null;
  const many = photos.length > 1;

  useEffect(() => {
    const d = ref.current;
    if (open && !d.open) { d.showModal(); dropPointerFocus(); }
    if (!open && d.open) d.close();
  }, [open]);

  const go = (i) => { if (i >= 0 && i < photos.length) onIndex(i); };

  const setOffset = (dx) => {
    trackRef.current.style.transform = `translateX(calc(${-index * 100}% + ${dx}px))`;
  };

  const down = (e) => {
    e.stopPropagation(); // keep the book page's swipe-back out of this
    if (!many || e.pointerType === 'mouse' || e.target.closest('button')) return;
    drag.current = { x: e.clientX, y: e.clientY, dx: 0, mode: null };
  };
  const move = (e) => {
    const s = drag.current;
    if (!s) return;
    const mx = e.clientX - s.x, my = e.clientY - s.y;
    if (!s.mode) {
      if (Math.abs(mx) < 8 && Math.abs(my) < 8) return;
      s.mode = Math.abs(mx) > Math.abs(my) ? 'swipe' : 'none';
    }
    if (s.mode !== 'swipe') return;
    s.dx = mx;
    trackRef.current.classList.add('dragging');
    setOffset(mx);
  };
  const up = () => {
    const s = drag.current;
    drag.current = null;
    if (!s || s.mode !== 'swipe') return;
    moved.current = true;
    trackRef.current.classList.remove('dragging');
    const threshold = Math.min(80, innerWidth * 0.2);
    if (s.dx < -threshold) go(index + 1); else if (s.dx > threshold) go(index - 1);
    setOffset(0);
  };

  const key = (e) => {
    if (e.key === 'ArrowLeft') go(index - 1);
    if (e.key === 'ArrowRight') go(index + 1);
  };

  return (
    <dialog
      ref={ref}
      className={`viewer${many ? ' has-nav' : ''}`}
      aria-label={photos[index]?.alt}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={() => { if (moved.current) moved.current = false; else onClose(); }}
      onKeyDown={key}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
    >
      <div className="viewer-track" ref={trackRef} style={{ transform: `translateX(${-(index ?? 0) * 100}%)` }}>
        {open && photos.map((p) => (
          <div className="viewer-slide" key={p.src}><img src={p.src} alt={p.alt} draggable={false} /></div>
        ))}
      </div>
      <Button variant="close" icon={Cancel01Icon} iconSize={20} iconStroke={1.8} aria-label={t('detail.close')} onClick={(e) => { e.stopPropagation(); onClose(); }} autoFocus />
      {many && (
        <div className="viewer-nav">
          <Button variant="close" icon={ArrowLeft01Icon} iconSize={20} iconStroke={1.8} aria-label={t('detail.prev')} disabled={index === 0} onClick={(e) => { e.stopPropagation(); go(index - 1); }} />
          <Button variant="close" icon={ArrowRight01Icon} iconSize={20} iconStroke={1.8} aria-label={t('detail.next')} disabled={index === photos.length - 1} onClick={(e) => { e.stopPropagation(); go(index + 1); }} />
        </div>
      )}
    </dialog>
  );
}
