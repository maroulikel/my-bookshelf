import { useState } from 'react';
import { useT } from '../i18n/index.jsx';

// A book cover image that fades in once loaded (no flash) and falls back to a
// typographic placeholder if there's no image or it fails to load.
// Covers that have already shown once. Switching tabs remounts the grid; those covers come from
// the browser cache, so they appear at once instead of fading in again (which looked like flicker).
const shown = new Set();

export default function Cover({ src, alt, title, author, eager = false }) {
  const t = useT();
  const [state, setState] = useState(() => (shown.has(src) ? 'loaded' : 'loading')); // loading | loaded | failed
  const markLoaded = () => { shown.add(src); setState('loaded'); };

  if (!src || state === 'failed') {
    return (
      <div className="ph" role="img" aria-label={t('detail.coverMissing', { title })}>
        <span className="ph-t">{title}</span>
        {author && <span className="ph-a">{author}</span>}
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      className={state === 'loaded' ? 'is-loaded' : undefined}
      ref={(img) => { if (img?.complete && img.naturalWidth && state === 'loading') markLoaded(); }}
      onLoad={markLoaded}
      onError={() => setState('failed')}
    />
  );
}
