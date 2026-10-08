import { useState } from 'react';
import { useT } from '../i18n/index.jsx';

// A book cover image that fades in once loaded (no flash) and falls back to a
// typographic placeholder if there's no image or it fails to load.
export default function Cover({ src, alt, title, author, eager = false }) {
  const t = useT();
  const [state, setState] = useState('loading'); // loading | loaded | failed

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
      ref={(img) => { if (img?.complete && img.naturalWidth && state === 'loading') setState('loaded'); }}
      onLoad={() => setState('loaded')}
      onError={() => setState('failed')}
    />
  );
}
