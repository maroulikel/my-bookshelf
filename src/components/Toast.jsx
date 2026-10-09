import { useEffect, useRef } from 'react';

// A short, gentle message at the bottom of the screen ("Book added").
export default function Toast({ toast, onDone }) {
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => done.current(), 2800);
    return () => clearTimeout(id);
  }, [toast]); // only restart the timer for a new message
  return (
    <div className="toast-region" role="status" aria-live="polite">
      {toast && <div key={toast.id} className="toast">{toast.text}</div>}
    </div>
  );
}
