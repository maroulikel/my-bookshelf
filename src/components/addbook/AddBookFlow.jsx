import { useEffect, useRef, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { ArrowLeft01Icon, Cancel01Icon } from '@hugeicons/core-free-icons';
import { useT } from '../../i18n/index.jsx';
import PhotoStep from './PhotoStep.jsx';
import CropScreen from './CropScreen.jsx';
import WhenStep from './WhenStep.jsx';
import DetailsStep, { detailsProblems } from './DetailsStep.jsx';
import ReviewStep from './ReviewStep.jsx';
import ConfirmDialog from '../ConfirmDialog.jsx';
import { resize, coverImages, backImages } from '../../lib/imageProcessing.js';
import { createBook, updateBook, emptyDetails } from '../../lib/bookMutations.js';
import { readBook } from '../../lib/readBook.js';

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
  const cropRef = useRef(null);
  const [cropStatus, setCropStatus] = useState('loading');            // the crop screen's state
  const [backSkipped, setBackSkipped] = useState(false);
  // When you read it is optional: nothing pre-selected for a new book.
  const [when, setWhen] = useState(() => (book
    ? { season: book.read_season ?? null, year: book.read_year ?? null }
    : { season: null, year: null }));
  const [details, setDetails] = useState(() => (book ? detailsFrom(book) : emptyDetails()));
  const [showErrors, setShowErrors] = useState(false);
  const [saving, setSaving] = useState(null);      // null | { progress }
  const [saveError, setSaveError] = useState(null);
  const [confirmClose, setConfirmClose] = useState(false);
  const initial = useRef({ when, details });
  // Reading the details from the photos (new books only). 'auto' shows whatever the reading
  // gives (approve screen, or the form if something's missing); 'form' once the person edits.
  const [reading, setReading] = useState(null);     // null | { status: 'pending' | 'ok' | 'failed', complete?, note? }
  const [detailsView, setDetailsView] = useState(mode === 'add' ? 'auto' : 'form');
  const readFor = useRef(null);                      // the photos the current reading is for
  const autoFilled = useRef(null);                   // details as last filled in by the reading
  const detailsRef = useRef(details);
  useEffect(() => { detailsRef.current = details; }, [details]);
  const untouched = () => JSON.stringify(detailsRef.current) === JSON.stringify(autoFilled.current || emptyDetails());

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
  useEffect(() => { bodyRef.current?.scrollTo(0, 0); }, [stepIndex, cropping, detailsView]);

  // Once the photos are done (past the back cover step), read the details in the background,
  // so they're usually ready by the time "When did you read it?" is answered.
  useEffect(() => {
    if (mode !== 'add' || stepIndex < 2 || !photos.front) return;
    const key = { front: photos.front, back: photos.back };
    if (readFor.current && readFor.current.front === key.front && readFor.current.back === key.back) return;
    readFor.current = key;
    setReading({ status: 'pending' });
    if (untouched()) setDetailsView('auto');
    readBook({ front: photos.front.flat, back: photos.back?.flat }).then((result) => {
      if (readFor.current !== key) return; // photos changed meanwhile: a newer reading is on its way
      if (result.status !== 'ok') {
        setReading({ status: 'failed', note: t(`add.review.failed.${result.reason}`) });
        setDetailsView('form');
        return;
      }
      // Fill in only if the person hasn't typed anything themselves.
      const next = { ...emptyDetails(), ...result.details };
      const fill = untouched();
      if (fill) { autoFilled.current = next; setDetails(next); }
      // The view is decided once, here: approve if everything needed was found, else the form.
      const complete = fill && !detailsProblems(next).length;
      setReading({ status: 'ok', complete, note: fill && !complete ? t('add.review.partial') : null });
      if (!complete) setDetailsView('form');
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, stepIndex, photos.front, photos.back]);

  const requestClose = () => {
    if (saving) return;
    if (dirty) setConfirmClose(true); else onClose();
  };

  const coverPreview = photos.front?.url || book?.coverUrl || null;
  const backPreview = photos.back?.url || book?.backUrl || null;

  const readingPending = mode === 'add' && step === 'details' && detailsView === 'auto' && reading?.status === 'pending';
  const showReview = mode === 'add' && step === 'details' && detailsView === 'auto' && !!reading?.complete;
  // A short note above the form when the reading found nothing or not everything.
  const formNote = mode === 'add' ? reading?.note || null : null;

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

  // Done on the crop page: back to the photo step, with the cropped photo in place (it can be
  // edited, deleted, or kept with Next). `edit` keeps what's needed to adjust the crop later.
  const cropped = (flat, edit) => {
    const preview = resize(flat, { height: 700 }).toDataURL('image/jpeg', 0.85);
    const which = cropping.which;
    setPhotos((p) => ({ ...p, [which]: { flat, url: preview, edit } }));
    if (which === 'back') setBackSkipped(false);
    setCropping(null);
  };
  const cropKey = useRef(0);
  const startCrop = (which, from) => { cropKey.current += 1; setCropping({ which, ...from }); };
  const removePhoto = (which) => setPhotos((p) => ({ ...p, [which]: null }));
  const editPhoto = (which) => (photos[which]?.edit ? () => startCrop(which, { edit: photos[which].edit }) : null);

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
      onCancel={(e) => {
        // Only the dialog's own Esc / back gesture: closing the camera or photo picker also fires
        // "cancel" (on its file input), and that must not close the flow.
        if (e.target !== dialogRef.current) return;
        e.preventDefault();
        if (cropping) setCropping(null); else requestClose();
      }}
    >
      <div className="flow">
        {cropping ? (
          // The crop page is its own page: back arrow and its own title, no step dots.
          <header className="flow-head is-page">
            <button type="button" className="close-btn" aria-label={t('add.back')} onClick={() => setCropping(null)} disabled={cropStatus === 'working'}>
              <HugeiconsIcon icon={ArrowLeft01Icon} size={20} strokeWidth={1.8} absoluteStrokeWidth aria-hidden="true" />
            </button>
            <span className="flow-head-page-title">{t('add.crop.title')}</span>
          </header>
        ) : (
        <header className="flow-head">
          <button type="button" className="close-btn" aria-label={t('detail.close')} onClick={requestClose} disabled={!!saving}>
            <HugeiconsIcon icon={Cancel01Icon} size={18} strokeWidth={1.6} absoluteStrokeWidth aria-hidden="true" />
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
        )}

        <div className="flow-body" ref={bodyRef}>
          {cropping ? (
            <CropScreen
              key={cropKey.current}
              ref={cropRef}
              file={cropping.file}
              edit={cropping.edit}
              onCancel={() => setCropping(null)}
              onDone={cropped}
              onStatus={setCropStatus}
              onRemove={() => {
                // Delete this photo (and any earlier one for this step): back to the examples.
                removePhoto(cropping.which);
                setCropping(null);
              }}
            />
          ) : step === 'front' ? (
            <PhotoStep
              kind="front"
              title={t('add.photo.frontTitle')}
              previewUrl={coverPreview}
              previewAlt={t('add.photo.frontTitle')}
              onFile={(file) => startCrop('front', { file })}
              onEdit={editPhoto('front')}
              onRemove={photos.front ? () => removePhoto('front') : null}
            />
          ) : step === 'back' ? (
            <PhotoStep
              kind="back"
              title={t('add.photo.backTitle')}
              previewUrl={backPreview}
              previewAlt={t('add.photo.backTitle')}
              onFile={(file) => startCrop('back', { file })}
              onEdit={editPhoto('back')}
              onRemove={photos.back ? () => removePhoto('back') : null}
              skip={mode === 'add' && !photos.back ? { onSkip: () => { setBackSkipped(true); setStepIndex((i) => i + 1); } } : null}
            />
          ) : step === 'when' ? (
            <WhenStep
              value={when}
              onChange={setWhen}
              onSkip={() => { setWhen({ season: null, year: null }); setStepIndex((i) => i + 1); }}
            />
          ) : readingPending ? (
            <div className="flow-center reading">
              <div className="spinner" aria-hidden="true" />
              <p className="flow-note" role="status">{t('add.review.reading')}</p>
              <button type="button" className="link-btn" onClick={() => setDetailsView('form')}>{t('add.review.typeInstead')}</button>
            </div>
          ) : showReview ? (
            <ReviewStep value={details} coverUrl={coverPreview} onEdit={() => setDetailsView('form')} />
          ) : (
            <DetailsStep value={details} onChange={setDetails} coverUrl={coverPreview} showErrors={showErrors} note={formNote} />
          )}
        </div>

        {cropping ? (
          // The crop page: Back returns to the photo step unchanged, Done keeps this crop.
          <footer className="flow-foot">
            <div className="flow-buttons">
              <button type="button" className="btn-pill" onClick={() => setCropping(null)} disabled={cropStatus === 'working'}>{t('add.back')}</button>
              <button
                type="button"
                className="btn-pill btn-primary"
                onClick={() => cropRef.current?.confirm()}
                disabled={cropStatus !== 'ready' && cropStatus !== 'working'}
                aria-busy={cropStatus === 'working'}
              >
                {cropStatus === 'working' ? t('add.crop.working') : t('add.crop.done')}
              </button>
            </div>
          </footer>
        ) : (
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
                disabled={!!saving || readingPending || (!isLast && !canGoNext) || (mode === 'back' && !photos.back)}
              >
                {saving ? t('add.saving') : showReview ? t('add.review.approve') : isLast ? t('add.save') : t('add.next')}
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

