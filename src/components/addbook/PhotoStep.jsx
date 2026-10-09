import { useRef, useState } from 'react';
import { useT } from '../../i18n/index.jsx';

const isTouchDevice = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

// One photo step (front or back cover): take / choose / upload / drop a photo.
// `previewUrl`: the current (cropped or existing) image, if any.
export default function PhotoStep({ title, previewUrl, previewAlt, onFile, skip }) {
  const t = useT();
  const camera = useRef(null);
  const library = useRef(null);
  const [over, setOver] = useState(false);
  const touch = isTouchDevice();

  const pick = (e) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // so the same file can be picked again
    if (file) onFile(file);
  };
  const onDrop = (e) => {
    e.preventDefault();
    setOver(false);
    const file = [...(e.dataTransfer?.files || [])].find((f) => f.type.startsWith('image/') || /\.hei[cf]$/i.test(f.name));
    if (file) onFile(file);
  };

  return (
    <div className="photo-step">
      <h2 className="flow-title">{title}</h2>
      <div
        className={`dropzone${over ? ' is-over' : ''}${previewUrl ? ' has-photo' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
      >
        {previewUrl
          ? <div className="photo-preview"><img src={previewUrl} alt={previewAlt} /></div>
          : (
            <div className="dropzone-empty" aria-hidden="true">
              <svg viewBox="0 0 48 48" width="40" height="40"><rect x="10" y="6" width="28" height="36" rx="2" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M14 6v36" stroke="currentColor" strokeWidth="1.6" /></svg>
              {!touch && <span>{t('add.photo.dropHere')}</span>}
            </div>
          )}
      </div>

      <div className="photo-buttons">
        {touch ? (
          <>
            <button type="button" className="btn-pill btn-primary" onClick={() => camera.current.click()}>{t('add.photo.take')}</button>
            <button type="button" className="btn-pill" onClick={() => library.current.click()}>{t('add.photo.library')}</button>
          </>
        ) : (
          <button type="button" className="btn-pill btn-primary" onClick={() => library.current.click()}>
            {previewUrl ? t('add.photo.replace') : t('add.photo.upload')}
          </button>
        )}
        {/* Same input, with and without capture: camera vs. photo library on phones. */}
        <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={pick} />
        <input ref={library} type="file" accept="image/*,.heic,.heif" hidden onChange={pick} />
      </div>

      <p className="flow-tip">{t('add.photo.tip')}</p>

      {skip && (
        <div className="skip">
          <button type="button" className="link-btn" onClick={skip.onSkip}>{t('add.photo.skip')}</button>
          <p className="flow-note">{t('add.photo.skipNote')}</p>
        </div>
      )}
    </div>
  );
}
