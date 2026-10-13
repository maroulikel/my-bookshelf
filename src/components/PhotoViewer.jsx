import { useEffect, useRef } from 'react';
import { Cancel01Icon } from '@hugeicons/core-free-icons';
import Button from './Button.jsx';
import { useT } from '../i18n/index.jsx';

// A book photo shown fullscreen over the book page. `photo` is { src, alt } or null.
// Closes with the × button, Esc, or a tap anywhere on the photo.
export default function PhotoViewer({ photo, onClose }) {
  const t = useT();
  const ref = useRef(null);

  useEffect(() => {
    const d = ref.current;
    if (photo && !d.open) d.showModal();
    if (!photo && d.open) d.close();
  }, [photo]);

  return (
    <dialog
      ref={ref}
      className="viewer"
      aria-label={photo?.alt}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={onClose}
      onPointerDown={(e) => e.stopPropagation()} // keep the book page's swipe-back out of this
    >
      {photo && <img src={photo.src} alt={photo.alt} />}
      <Button variant="close" icon={Cancel01Icon} iconSize={20} iconStroke={1.8} aria-label={t('detail.close')} onClick={onClose} autoFocus />
    </dialog>
  );
}
