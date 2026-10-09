import { useMemo } from 'react';
import { useI18n } from '../../i18n/index.jsx';
import { CATEGORY_KEYS, categoryLabel } from '../../i18n/categories.js';

// The book's details as an editable form: pre-filled from the photos when they could be read,
// typed in by hand otherwise, and used for editing a book later.
export default function DetailsStep({ value, onChange, coverUrl, showErrors, note }) {
  const { t, lang } = useI18n();
  // Updates build on the latest state (not this render's copy), so quick taps never overwrite each other.
  const set = (field) => (e) => { const v = e.target.value; onChange((prev) => ({ ...prev, [field]: v })); };
  const toggle = (key) => onChange((prev) => ({
    ...prev,
    categories: prev.categories.includes(key) ? prev.categories.filter((c) => c !== key) : [...prev.categories, key],
  }));
  const categories = useMemo(() => {
    const collator = new Intl.Collator(lang, { sensitivity: 'base' });
    return CATEGORY_KEYS.map((key) => ({ key, label: categoryLabel(t, key) })).sort((a, b) => collator.compare(a.label, b.label));
  }, [t, lang]);

  const missing = detailsProblems(value);
  const err = (field) => showErrors && missing.includes(field);

  return (
    <div className="details-step">
      <div className="details-cover">
        <div className="media"><div className="cover">{coverUrl && <img src={coverUrl} alt="" className="is-loaded" />}</div></div>
      </div>
      <div className="details-form">
        <h2 className="flow-title">{t('add.details.title')}</h2>
        {note && <p className="flow-note details-note" role="status">{note}</p>}

        <label className={`field${err('title') ? ' has-error' : ''}`}>
          <span className="field-label">{t('add.details.bookTitle')} *</span>
          <input type="text" value={value.title} onChange={set('title')} required autoComplete="off" />
          {err('title') && <span className="field-error">{t('add.details.required')}</span>}
        </label>

        <label className={`field${err('author') ? ' has-error' : ''}`}>
          <span className="field-label">{t('add.details.author')} *</span>
          <input type="text" value={value.author} onChange={set('author')} required autoComplete="off" />
          {err('author') && <span className="field-error">{t('add.details.required')}</span>}
        </label>

        <label className="field">
          <span className="field-label">{t('add.details.language')}</span>
          <span className="select-pill">
            <select value={value.language} onChange={set('language')}>
              <option value="el">{t('add.details.languages.el')}</option>
              <option value="en">{t('add.details.languages.en')}</option>
              <option value="other">{t('add.details.languages.other')}</option>
            </select>
          </span>
        </label>

        <fieldset className={`field${err('categories') ? ' has-error' : ''}`}>
          <legend className="field-label">{t('add.details.categories')} *</legend>
          <div className="chips">
            {categories.map(({ key, label }) => (
              <button
                key={key} type="button" aria-pressed={value.categories.includes(key)}
                className={`chip chip-small${value.categories.includes(key) ? ' is-on' : ''}`}
                onClick={() => toggle(key)}
              >
                {label}
              </button>
            ))}
          </div>
          {err('categories') && <span className="field-error">{t('add.details.pickCategory')}</span>}
        </fieldset>

        <label className="field">
          <span className="field-label">{t('add.details.publisher')}</span>
          <input type="text" value={value.publisher} onChange={set('publisher')} autoComplete="off" />
        </label>

        <label className="field">
          <span className="field-label">{t('add.details.isbn')}</span>
          <input type="text" inputMode="numeric" value={value.isbn} onChange={set('isbn')} autoComplete="off" />
        </label>

        <label className="field">
          <span className="field-label">{t('add.details.summary')}</span>
          <span className="field-hint">{t('add.details.summaryHint')}</span>
          <textarea rows={6} value={value.summary} onChange={set('summary')} />
        </label>
      </div>
    </div>
  );
}

export function detailsProblems(v) {
  const problems = [];
  if (!v.title.trim()) problems.push('title');
  if (!v.author.trim()) problems.push('author');
  if (!v.categories.length) problems.push('categories');
  return problems;
}
