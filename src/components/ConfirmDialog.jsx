import { useEffect, useId, useRef } from 'react';
import Button from './Button.jsx';
import { dropPointerFocus } from '../lib/inputMode.js';

// A small "Are you sure?" dialog in the app's style. Opens when `open` is true.
// `children` (optional): extra content under the message, e.g. a checkbox.
export default function ConfirmDialog({ open, title, message, confirmLabel, cancelLabel, danger, busy, onConfirm, onCancel, children }) {
  const ref = useRef(null);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current;
    if (open && !d.open) { d.showModal(); dropPointerFocus(); }
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className="confirm"
      aria-labelledby={titleId}
      onCancel={(e) => { e.preventDefault(); if (!busy) onCancel(); }}
      onClick={(e) => { if (e.target === ref.current && !busy) onCancel(); }}
    >
      <div className="confirm-inner">
        <h2 id={titleId} className="confirm-title">{title}</h2>
        {message && <p className="confirm-text">{message}</p>}
        {children}
        <div className="confirm-actions">
          <Button onClick={onCancel} disabled={busy} autoFocus>{cancelLabel}</Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm} disabled={busy}>{confirmLabel}</Button>
        </div>
      </div>
    </dialog>
  );
}
