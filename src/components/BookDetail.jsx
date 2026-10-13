import { useEffect, useRef, useState } from 'react';
import { ArrowLeft01Icon } from '@hugeicons/core-free-icons';
import Button from './Button.jsx';
import Cover from './Cover.jsx';
import { readText } from '../lib/reading.js';
import { useT } from '../i18n/index.jsx';
import { categoryLabel } from '../i18n/categories.js';
import ConfirmDialog from './ConfirmDialog.jsx';
import PhotoViewer from './PhotoViewer.jsx';
import { dropPointerFocus, usedKeyboard } from '../lib/inputMode.js';

const CLOSE_MS = 300;

// A cover frame that opens its photo fullscreen. Without a photo (placeholder cover) it stays plain.
function PhotoFrame({ src, alt, index, onOpen, children }) {
  if (!src) return <div className="frame">{children}</div>;
  return (
    <div className="frame">
      <Button variant="link" className="photo-open" aria-label={alt} onClick={() => onOpen(index)} />
      {children}
    </div>
  );
}

// Detail view: a full page, shown instantly on phones and sliding in from the right on desktop. Back closes it:
// the ← button, Esc, the browser/phone back gesture (App handles the history entry), or a swipe
// to the right. `book` set → opens; `book` cleared while open (e.g. browser back) → slides out.
// onClose is called once the closing animation has finished.
// `fromShelf` (optional): the owner's shelf name, for books opened from a friend's shelf.
// `actions` (only for your own books): { onEdit, onAddBack, onDelete }.
export default function BookDetail({ book, fromShelf, actions, onClose, returnFocusTo }) {
  const t = useT();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState(null);
  const [photo, setPhoto] = useState(null); // index of the photo open fullscreen, or null
  const dialogRef = useRef(null);
  const sheetRef = useRef(null);
  const [shown, setShown] = useState(null); // the book currently rendered (kept during the close animation)
  const closing = useRef(false);

  // Open
  useEffect(() => {
    if (!book) return;
    const dialog = dialogRef.current;
    setShown(book);
    closing.current = false;
    if (!dialog.open) { dialog.showModal(); dropPointerFocus(); }
    document.body.style.overflow = 'hidden';
    sheetRef.current.scrollTop = 0;
    sheetRef.current.style.transform = '';
    const raf = requestAnimationFrame(() => requestAnimationFrame(() => dialog.classList.add('open')));
    return () => cancelAnimationFrame(raf);
  }, [book]);

  // Cleared from outside (browser back): slide out too.
  useEffect(() => {
    if (!book && dialogRef.current.open) close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book]);

  const close = () => {
    const dialog = dialogRef.current;
    if (!dialog.open || closing.current) return;
    closing.current = true;
    dialog.classList.remove('open');
    sheetRef.current.style.transform = '';
    // No animation on phones (the page just appears/disappears) or when motion is reduced.
    const instant = matchMedia('(prefers-reduced-motion: reduce), (max-width: 743px)').matches;
    setTimeout(() => {
      dialog.close();
      document.body.style.overflow = '';
      closing.current = false;
      if (usedKeyboard()) returnFocusTo?.current?.focus({ preventScroll: true });
      onClose();
    }, instant ? 0 : CLOSE_MS);
  };

  // Swipe right to go back (touch / pen). Vertical swipes still scroll the page.
  useEffect(() => {
    const sheet = sheetRef.current;
    let startX = 0, startY = 0, dx = 0, mode = null; // mode: null | 'undecided' | 'swipe' | 'scroll'
    const down = (e) => {
      if (e.pointerType === 'mouse' || e.target.closest('button, a, input, textarea, select, dialog.viewer')) return; // the photo viewer has its own swipe
      startX = e.clientX; startY = e.clientY; dx = 0; mode = 'undecided';
    };
    const move = (e) => {
      if (!mode || mode === 'scroll') return;
      const mx = e.clientX - startX, my = e.clientY - startY;
      if (mode === 'undecided') {
        if (Math.abs(mx) < 8 && Math.abs(my) < 8) return;
        mode = mx > 0 && Math.abs(mx) > Math.abs(my) * 1.3 ? 'swipe' : 'scroll';
        if (mode === 'scroll') return;
      }
      dx = Math.max(0, mx);
      sheet.classList.add('dragging');
      sheet.style.transform = `translateX(${dx}px)`;
    };
    const end = () => {
      if (mode === 'swipe') {
        sheet.classList.remove('dragging');
        if (dx > Math.min(120, innerWidth * 0.25)) close(); else sheet.style.transform = '';
      }
      mode = null;
    };
    const touchMove = (e) => { if (mode === 'swipe') e.preventDefault(); };
    sheet.addEventListener('pointerdown', down);
    sheet.addEventListener('pointermove', move);
    sheet.addEventListener('pointerup', end);
    sheet.addEventListener('pointercancel', end);
    sheet.addEventListener('touchmove', touchMove, { passive: false });
    return () => {
      sheet.removeEventListener('pointerdown', down);
      sheet.removeEventListener('pointermove', move);
      sheet.removeEventListener('pointerup', end);
      sheet.removeEventListener('pointercancel', end);
      sheet.removeEventListener('touchmove', touchMove);
    };
  });

  const b = shown;
  // The photos that can open fullscreen, in page order (front, then back).
  const photos = b ? [
    b.coverUrl && { src: b.coverUrl, alt: t('detail.coverOf', { title: b.title }) },
    b.backUrl && { src: b.backUrl, alt: t('detail.backCoverOf', { title: b.title }) },
  ].filter(Boolean) : [];
  return (
    <dialog
      ref={dialogRef}
      className="sheet"
      aria-labelledby="detail-title"
      onCancel={(e) => { e.preventDefault(); close(); }} // Esc
    >
      <div className={`sheet-inner${b && actions ? ' has-actions' : ''}`} ref={sheetRef}>
        <header className="page-bar">
          <Button variant="back" icon={ArrowLeft01Icon} iconSize={20} iconStroke={1.8} onClick={close} autoFocus>
            {t('detail.backToShelf')}
          </Button>
        </header>
        {b && (
          <div className="page-body">
            <div className={`d-covers${b.backUrl ? '' : ' single'}`}>
              <figure>
                <PhotoFrame src={b.coverUrl} alt={t('detail.coverOf', { title: b.title })} index={0} onOpen={setPhoto}>
                  <Cover src={b.coverUrl} alt={t('detail.coverOf', { title: b.title })} title={b.title} author={b.author} eager />
                </PhotoFrame>
                {b.backUrl && <figcaption>{t('detail.front')}</figcaption>}
              </figure>
              {b.backUrl && (
                <figure>
                  <PhotoFrame src={b.backUrl} alt={t('detail.backCoverOf', { title: b.title })} index={b.coverUrl ? 1 : 0} onOpen={setPhoto}>
                    <Cover src={b.backUrl} alt={t('detail.backCoverOf', { title: b.title })} title={b.title} eager />
                  </PhotoFrame>
                  <figcaption>{t('detail.back')}</figcaption>
                </figure>
              )}
            </div>
            <h2 id="detail-title" className="d-title" lang={b.language || undefined}>{b.title}</h2>
            {fromShelf && <p className="d-from">{t('detail.fromShelf', { shelf: fromShelf })}</p>}
            {b.author && <p className="d-sub">{b.author}</p>}
            {/* When you read it is only shown on your own books (the only ones that get `actions`). */}
            {actions && readText(b, t) && <p className="d-sub d-read">{readText(b, t)}</p>}
            <hr />
            {b.categories.length > 0 && <p className="d-sub">{b.categories.map((c) => categoryLabel(t, c)).join(' · ')}</p>}
            {b.summary && (
              <>
                <hr />
                <p className="d-desc" lang={b.summary_language || undefined}>{b.summary}</p>
              </>
            )}
            {/* An older book without a back cover photo: add it here (Edit and Delete are in the bar). */}
            {actions && !b.back_path && (
              <>
                <hr />
                <div className="d-actions">
                  <Button onClick={() => actions.onAddBack(b)}>{t('actions.addBack')}</Button>
                </div>
              </>
            )}
          </div>
        )}
        {/* Your own book: Edit | Delete stay at the bottom of the screen, half the width each. */}
        {b && actions && (
          <footer className="page-actions">
            {deleteError && <p className="flow-error" role="alert">{t('actions.deleteError', { message: deleteError })}</p>}
            <div className="page-actions-row">
              <Button onClick={() => actions.onEdit(b)}>{t('actions.edit')}</Button>
              <Button variant="danger-quiet" onClick={() => { setDeleteError(null); setConfirmDelete(true); }}>{t('actions.delete')}</Button>
            </div>
          </footer>
        )}
        <PhotoViewer photos={photos} index={photo} onIndex={setPhoto} onClose={() => setPhoto(null)} />
        <ConfirmDialog
          open={confirmDelete}
          title={t('actions.deleteTitle')}
          message={t('actions.deleteText')}
          confirmLabel={deleting ? t('actions.deleting') : t('actions.delete')}
          cancelLabel={t('actions.cancel')}
          danger
          busy={deleting}
          onCancel={() => setConfirmDelete(false)}
          onConfirm={async () => {
            setDeleting(true);
            try {
              await actions.onDelete(b);
              setConfirmDelete(false);
              close();
            } catch (e) {
              setDeleteError(e.message || String(e));
              setConfirmDelete(false);
            } finally {
              setDeleting(false);
            }
          }}
        />
      </div>
    </dialog>
  );
}
