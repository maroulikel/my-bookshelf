import { useEffect, useRef, useState } from 'react';
import Cover from './Cover.jsx';
import { readText } from '../lib/reading.js';
import { useT } from '../i18n/index.jsx';
import { categoryLabel } from '../i18n/categories.js';
import ConfirmDialog from './ConfirmDialog.jsx';

const CLOSE_MS = 260;

// Detail view: centred modal on desktop, bottom sheet (swipe down to close) on phones.
// `book` set → opens; onClose is called once the closing animation has finished.
// `fromShelf` (optional): the owner's shelf name, for books opened from a friend's shelf.
// `actions` (only for your own books): { onEdit, onAddBack, onDelete }.
export default function BookDetail({ book, fromShelf, actions, onClose, returnFocusTo }) {
  const t = useT();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState(null);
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
    if (!dialog.open) dialog.showModal();
    document.body.style.overflow = 'hidden';
    sheetRef.current.scrollTop = 0;
    sheetRef.current.style.transform = '';
    const raf = requestAnimationFrame(() => requestAnimationFrame(() => dialog.classList.add('open')));
    return () => cancelAnimationFrame(raf);
  }, [book]);

  const close = () => {
    const dialog = dialogRef.current;
    if (!dialog.open || closing.current) return;
    closing.current = true;
    dialog.classList.remove('open');
    sheetRef.current.style.transform = '';
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    setTimeout(() => {
      dialog.close();
      document.body.style.overflow = '';
      closing.current = false;
      returnFocusTo?.current?.focus({ preventScroll: true });
      onClose();
    }, reduce ? 0 : CLOSE_MS);
  };

  // Swipe down to close (touch / pen on narrow screens)
  useEffect(() => {
    const sheet = sheetRef.current;
    let startY = 0, dy = 0, dragging = false;
    const down = (e) => {
      if (e.pointerType === 'mouse' || innerWidth >= 768) return;
      if (sheet.scrollTop > 0 || e.target.closest('.close-btn')) return;
      startY = e.clientY; dy = 0; dragging = true;
    };
    const move = (e) => {
      if (!dragging) return;
      dy = e.clientY - startY;
      if (dy > 0) { sheet.classList.add('dragging'); sheet.style.transform = `translateY(${dy}px)`; }
    };
    const end = () => {
      if (!dragging) return;
      dragging = false;
      sheet.classList.remove('dragging');
      if (dy > 90) close(); else sheet.style.transform = '';
    };
    const touchMove = (e) => { if (dragging && dy > 0) e.preventDefault(); };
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
  return (
    <dialog
      ref={dialogRef}
      className="sheet"
      aria-labelledby="detail-title"
      onCancel={(e) => { e.preventDefault(); close(); }}           // Esc
      onClick={(e) => { if (e.target === dialogRef.current) close(); }} // backdrop
    >
      <div className="sheet-inner" ref={sheetRef}>
        <div className="grabber" aria-hidden="true" />
        <button type="button" className="close-btn" aria-label={t('detail.close')} onClick={close} autoFocus>
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3.5 3.5 9 9m0-9-9 9" /></svg>
        </button>
        {b && (
          <div>
            <div className={`d-covers${b.backUrl ? '' : ' single'}`}>
              <figure>
                <div className="frame"><Cover src={b.coverUrl} alt={t('detail.coverOf', { title: b.title })} title={b.title} author={b.author} eager /></div>
                {b.backUrl && <figcaption>{t('detail.front')}</figcaption>}
              </figure>
              {b.backUrl && (
                <figure>
                  <div className="frame"><Cover src={b.backUrl} alt={t('detail.backCoverOf', { title: b.title })} title={b.title} eager /></div>
                  <figcaption>{t('detail.back')}</figcaption>
                </figure>
              )}
            </div>
            <h2 id="detail-title" className="d-title" lang={b.language || undefined}>{b.title}</h2>
            {fromShelf && <p className="d-from">{t('detail.fromShelf', { shelf: fromShelf })}</p>}
            {b.author && <p className="d-sub">{b.author}</p>}
            {readText(b, t) && <p className="d-sub d-read">{readText(b, t)}</p>}
            <hr />
            {b.categories.length > 0 && <p className="d-sub">{b.categories.map((c) => categoryLabel(t, c)).join(' · ')}</p>}
            {b.summary && (
              <>
                <hr />
                <p className="d-desc" lang={b.summary_language || undefined}>{b.summary}</p>
              </>
            )}
            {actions && (
              <>
                <hr />
                <div className="d-actions">
                  <button type="button" className="btn-pill" onClick={() => actions.onEdit(b)}>{t('actions.edit')}</button>
                  {!b.back_path && <button type="button" className="btn-pill" onClick={() => actions.onAddBack(b)}>{t('actions.addBack')}</button>}
                  <button type="button" className="btn-pill btn-danger-quiet" onClick={() => { setDeleteError(null); setConfirmDelete(true); }}>{t('actions.delete')}</button>
                </div>
                {deleteError && <p className="flow-error" role="alert">{t('actions.deleteError', { message: deleteError })}</p>}
              </>
            )}
          </div>
        )}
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
