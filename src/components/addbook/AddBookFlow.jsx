import { useEffect, useRef, useState } from 'react';
import { useT } from '../../i18n/index.jsx';
import PhotoStep from './PhotoStep.jsx';
import CropScreen from './CropScreen.jsx';
import WhenStep from './WhenStep.jsx';
import DetailsStep, { detailsProblems } from './DetailsStep.jsx';
import ConfirmDialog from '../ConfirmDialog.jsx';
import { resize, coverImages, backImages } from '../../lib/imageProcessing.js';
import { createBook, updateBook, emptyDetails } from '../../lib/bookMutations.js';

// mode: 'add' (new book), 'edit' (everything pre-filled), 'back' (just add a back cover).
// onSaved(bookId) after a successful save; onClose() to leave without saving.
export default function AddBookFlow({ mode, book, userId, onClose, onSaved }) {
  const t = useT();
  const dialogRef = useRef(null);
  const bodyRef = useRef(null);
  const steps = mode === 'back' ? ['back'] : ['front', 'back', 'when', 'details'];

  const [stepIndex, setStepIndex] = useState(0);
  const [photos, setPhotos] = useState({ front: null, back: null }); // { flat, url } for new photos
  const [cropping, setCropping] = useState(null);                     // { which, file }
  const [backSkipped, setBackSkipped] = useState(false);
  const [when, setWhen] = useState(() => (book
    ? { season: book.read_season ?? null, year: book.read_year ?? new Date().getFullYear() }
    : { season: currentSeason(), year: new Date().getFullYear() }));
  const [details, setDetails] = useState(() => (book ? detailsFrom(book) : emptyDetails()));
  const [showErrors, setShowErrors] = useState(false);
  const [saving, setSaving] = useState(null);      // null | { progress }
  const [saveError, setSaveError] = useState(null);
  const [confirmClose, setConfirmClose] = useState(false);
  const initial = useRef({ when, details });

  const step = steps[stepIndex];
  const dirty = !!photos.front || !!photos.back
    || JSON.stringify(when) !== JSON.stringify(initial.current.when)
    || JSON.stringify(details) !== JSON.stringify(initial.current.details);

  useEffect(() => {
    const d = dialogRef.current;
    if (!d.open) d.showModal();
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = ''; };
  }, []);
  useEffect(() => { bodyRef.current?.scrollTo(0, 0); }, [stepIndex, cropping]);

  const requestClose = () => {
    if (saving) return;
    if (dirty) setConfirmClose(true); else onClose();
  };

  const coverPreview = photos.front?.url || book?.coverUrl || null;
  const backPreview = photos.back?.url || book?.backUrl || null;

  const canGoNext = (() => {
    if (step === 'front') return !!coverPreview;
    if (step === 'back') return !!backPreview || backSkipped;
    return true;
  })();

  const goNext = () => {
    if (step === 'details' || (mode === 'back' && step === 'back')) { save(); return; }
    if (canGoNext) setStepIndex((i) => Math.min(i + 1, steps.length - 1));
  };
  const goBack = () => { if (stepIndex > 0) setStepIndex((i) => i - 1); };

  const cropped = (flat) => {
    const preview = resize(flat, { height: 700 }).toDataURL('image/jpeg', 0.85);
    const which = cropping.which;
    setPhotos((p) => ({ ...p, [which]: { flat, url: preview } }));
    if (which === 'back') setBackSkipped(false);
    setCropping(null);
    // A new photo was the point of this step: move on.
    if (mode !== 'back') setStepIndex((i) => Math.min(i + 1, steps.length - 1));
  };

  async function save() {
    if (mode !== 'back' && detailsProblems(details).length) { setShowErrors(true); return; }
    if (mode === 'add' && !photos.front) { setStepIndex(0); return; }
    if (mode === 'back' && !photos.back) return;
    setSaving({ progress: 0 });
    setSaveError(null);
    try {
      const images = {};
      if (photos.front) Object.assign(images, await coverImages(photos.front.flat));
      if (photos.back) Object.assign(images, await backImages(photos.back.flat));
      const onProgress = (p) => setSaving({ progress: p });
      let id;
      if (mode === 'add') {
        id = await createBook({ userId, details, when, images, onProgress });
      } else {
        await updateBook({
          userId, book, images, onProgress,
          details: mode === 'edit' ? details : null,
          when: mode === 'edit' ? when : null,
        });
        id = book.id;
      }
      onSaved(id);
    } catch (e) {
      setSaveError(e.message || String(e));
      setSaving(null);
    }
  }

  const title = mode === 'add' ? t('add.titleAdd') : mode === 'edit' ? t('add.titleEdit') : t('add.titleBack');
  const isLast = stepIndex === steps.length - 1;

  return (
    <dialog
      ref={dialogRef}
      className="flow-dialog"
      aria-label={title}
      onCancel={(e) => { e.preventDefault(); if (cropping) setCropping(null); else requestClose(); }}
    >
      <div className="flow">
        <header className="flow-head">
          <button type="button" className="close-btn" aria-label={t('detail.close')} onClick={requestClose} disabled={!!saving}>
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3.5 3.5 9 9m0-9-9 9" /></svg>
          </button>
          {steps.length > 1 && (
            <ol className="step-dots" aria-label={t('add.stepOf', { n: stepIndex + 1, total: steps.length })}>
              {steps.map((s, i) => (
                <li key={s} className={i === stepIndex ? 'is-current' : i < stepIndex ? 'is-done' : ''} aria-current={i === stepIndex ? 'step' : undefined}>
                  <span className="visually-hidden">{t(`add.steps.${s}`)}</span>
                </li>
              ))}
            </ol>
          )}
          <span className="flow-head-title">{title}</span>
        </header>

        <div className="flow-body" ref={bodyRef}>
          {cropping ? (
            <CropScreen key={cropping.file.name + cropping.file.lastModified} file={cropping.file} onCancel={() => setCropping(null)} onDone={cropped} />
          ) : step === 'front' ? (
            <PhotoStep
              title={t('add.photo.frontTitle')}
              previewUrl={coverPreview}
              previewAlt={t('add.photo.frontTitle')}
              onFile={(file) => setCropping({ which: 'front', file })}
            />
          ) : step === 'back' ? (
            <PhotoStep
              title={t('add.photo.backTitle')}
              previewUrl={backPreview}
              previewAlt={t('add.photo.backTitle')}
              onFile={(file) => setCropping({ which: 'back', file })}
              skip={mode === 'add' && !photos.back ? { onSkip: () => { setBackSkipped(true); setStepIndex((i) => i + 1); } } : null}
            />
          ) : step === 'when' ? (
            <WhenStep value={when} onChange={setWhen} />
          ) : (
            <DetailsStep value={details} onChange={setDetails} coverUrl={coverPreview} showErrors={showErrors} />
          )}
        </div>

        {!cropping && (
          <footer className="flow-foot">
            {saveError && <p className="flow-error" role="alert">{t('add.errors.save', { message: saveError })}</p>}
            {saving && (
              <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(saving.progress * 100)} aria-label={t('add.saving')}>
                <div className="progress-bar" style={{ width: `${Math.round(saving.progress * 100)}%` }} />
              </div>
            )}
            <div className="flow-buttons">
              {stepIndex > 0
                ? <button type="button" className="btn-pill" onClick={goBack} disabled={!!saving}>{t('add.back')}</button>
                : <span />}
              <button
                type="button"
                className="btn-pill btn-primary"
                onClick={goNext}
                disabled={!!saving || (!isLast && !canGoNext) || (mode === 'back' && !photos.back)}
              >
                {saving ? t('add.saving') : isLast ? t('add.save') : t('add.next')}
              </button>
            </div>
          </footer>
        )}
      </div>

      <ConfirmDialog
        open={confirmClose}
        title={mode === 'add' ? t('add.discardTitle') : t('add.discardChangesTitle')}
        confirmLabel={t('add.discard')}
        cancelLabel={t('add.keepEditing')}
        danger
        onConfirm={() => { setConfirmClose(false); onClose(); }}
        onCancel={() => setConfirmClose(false)}
      />
    </dialog>
  );
}

function currentSeason() {
  const m = new Date().getMonth(); // 0 = Jan
  if (m <= 1 || m === 11) return 'winter';
  if (m <= 4) return 'spring';
  if (m <= 7) return 'summer';
  return 'autumn';
}

function detailsFrom(book) {
  return {
    title: book.title || '',
    author: book.author || '',
    language: ['el', 'en'].includes(book.language) ? book.language : 'other',
    categories: book.categories || [],
    publisher: book.publisher || '',
    isbn: book.isbn || '',
    summary: book.summary || '',
  };
}

