import { useRef, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { CropIcon, Delete02Icon } from '@hugeicons/core-free-icons';
import { useT } from '../../i18n/index.jsx';
import PhotoExamples from './PhotoExamples.jsx';

const isTouchDevice = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

// One photo step (front or back cover): title, a short tip, a good and a bad example (or the
// current photo, if there is one), then take / choose / upload. On a computer a photo can also
// be dropped anywhere on the step.
// `kind`: 'front' | 'back' (for the examples). `previewUrl`: the current photo, if any.
// For a photo taken in this flow: `onEdit` reopens the crop page on it, `onRemove` deletes it
// (to take or choose another); then Edit | Delete replace the take / choose buttons.
export default function PhotoStep({ kind, title, previewUrl, previewAlt, onFile, onEdit, onRemove, skip }) {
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
  // Closing the camera or the photo library without a photo fires "cancel" on the input, which
  // would otherwise reach the add-a-book dialog and close it. Stay on this step instead.
  const stayOnCancel = (e) => e.stopPropagation();
  const onDrop = (e) => {
    e.preventDefault();
    setOver(false);
    const file = [...(e.dataTransfer?.files || [])].find((f) => f.type.startsWith('image/') || /\.hei[cf]$/i.test(f.name));
    if (file) onFile(file);
  };

  // A photo taken in this flow: Edit | Delete. Otherwise: take / choose (phones) or upload.
  const actions = onRemove
    ? [
      ...(onEdit ? [{ key: 'edit', label: t('add.photo.edit'), icon: CropIcon, onClick: onEdit }] : []),
      { key: 'delete', label: t('add.photo.delete'), icon: Delete02Icon, onClick: onRemove },
    ]
    : touch
      ? [
        { key: 'take', primary: true, label: previewUrl ? t('add.photo.retake') : t('add.photo.take'), onClick: () => camera.current.click() },
        { key: 'library', label: t('add.photo.library'), onClick: () => library.current.click() },
      ]
      : [{ key: 'upload', primary: true, label: previewUrl ? t('add.photo.replace') : t('add.photo.upload'), onClick: () => library.current.click() }];

  return (
    <div
      className={`photo-step${over ? ' is-over' : ''}`}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(false); }}
      onDrop={onDrop}
    >
      <h2 className="flow-title">{title}</h2>
      <p className="flow-subtitle">{t('add.photo.tip')}</p>

      {previewUrl
        ? <div className="photo-current"><img src={previewUrl} alt={previewAlt} /></div>
        : <PhotoExamples kind={kind} />}

      <div className={`photo-buttons${onRemove ? ' is-manage' : ''}`}>
        {actions.map((a) => (
          <button key={a.key} type="button" className={`btn-pill${a.primary ? ' btn-primary' : ''}`} onClick={a.onClick}>
            {a.icon && <HugeiconsIcon className="btn-icon" icon={a.icon} size={16} strokeWidth={1.6} absoluteStrokeWidth aria-hidden="true" />}
            {a.label}
          </button>
        ))}
        {/* Same input, with and without capture: camera vs. photo library on phones. */}
        <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={pick} onCancel={stayOnCancel} />
        <input ref={library} type="file" accept="image/*,.heic,.heif" hidden onChange={pick} onCancel={stayOnCancel} />
      </div>
      {!touch && !onRemove && <p className="flow-note photo-drop-note">{t('add.photo.dropHere')}</p>}

      {skip && (
        <div className="skip">
          <button type="button" className="link-btn" onClick={skip.onSkip}>{t('add.photo.skip')}</button>
          <p className="flow-note">{t('add.photo.skipNote')}</p>
        </div>
      )}
    </div>
  );
}
