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

// Pick one of a few options, shown as chips (like the season chips): native radio buttons, so
// arrow keys and screen readers work as usual. The chosen chip is outlined.
//   <ChoiceChips legend name value options={[{ value, label }]} onChange(value) error>
export function ChoiceChips({ legend, name, value, options, onChange, error }) {
  const id = useId();
  const errorId = error ? `${id}-error` : undefined;
  return (
    <fieldset className={['field', error ? 'has-error' : ''].filter(Boolean).join(' ')} aria-describedby={errorId}>
      <legend className="field-label">{legend}</legend>
      <div className="chips season-chips">
        {options.map((o) => (
          <label key={o.value} className={`chip chip-choice${value === o.value ? ' is-on' : ''}`}>
            <input
              type="radio" className="visually-hidden" name={name || id} value={o.value}
              checked={value === o.value} onChange={() => onChange(o.value)} aria-invalid={error ? true : undefined}
            />
            {o.label}
          </label>
        ))}
      </div>
      {error && <span className="field-error" id={errorId}>{error}</span>}
    </fieldset>
  );
}
