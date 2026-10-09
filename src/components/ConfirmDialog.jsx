import { useEffect, useRef } from 'react';

// A small "Are you sure?" dialog in the app's style. Opens when `open` is true.
export default function ConfirmDialog({ open, title, message, confirmLabel, cancelLabel, danger, busy, onConfirm, onCancel }) {
  const ref = useRef(null);
  useEffect(() => {
    const d = ref.current;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className="confirm"
      aria-labelledby="confirm-title"
      onCancel={(e) => { e.preventDefault(); if (!busy) onCancel(); }}
      onClick={(e) => { if (e.target === ref.current && !busy) onCancel(); }}
    >
      <div className="confirm-inner">
        <h2 id="confirm-title" className="confirm-title">{title}</h2>
        {message && <p className="confirm-text">{message}</p>}
        <div className="confirm-actions">
          <button type="button" className="btn-pill" onClick={onCancel} disabled={busy} autoFocus>{cancelLabel}</button>
          <button type="button" className={`btn-pill ${danger ? 'btn-danger' : 'btn-primary'}`} onClick={onConfirm} disabled={busy}>{confirmLabel}</button>
        </div>
      </div>
    </dialog>
  );
}
