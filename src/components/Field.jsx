import { useId } from 'react';

// The app's text field (see the Input row in VISION.md): a label, an optional hint, the field
// and an optional error, with the existing .field styles in src/addbook.css.
//   <Field label hint error multiline rows …input props (value, onChange, maxLength, …)>
export default function Field({ label, hint, error, multiline = false, className, ...props }) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;
  const control = { id, 'aria-describedby': describedBy, 'aria-invalid': error ? true : undefined, ...props };
  return (
    <div className={['field', error ? 'has-error' : '', className].filter(Boolean).join(' ')}>
      <label className="field-label" htmlFor={id}>{label}</label>
      {hint && <span className="field-hint" id={hintId}>{hint}</span>}
      {multiline ? <textarea {...control} /> : <input type="text" {...control} />}
      {error && <span className="field-error" id={errorId}>{error}</span>}
    </div>
  );
}

// A checkbox with its label (e.g. "Also delete their books and photos").
export function Checkbox({ label, className, ...props }) {
  return (
    <label className={['check', className].filter(Boolean).join(' ')}>
      <input type="checkbox" {...props} />
      <span>{label}</span>
    </label>
  );
}
