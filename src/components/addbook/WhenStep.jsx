import { useT } from '../../i18n/index.jsx';
import { SEASON_EMOJI, readText } from '../../lib/reading.js';

const SEASONS = ['spring', 'summer', 'autumn', 'winter'];
const FIRST_YEAR = 2000;

// When did you read it? Entirely optional (Next is always available): the year first, then the
// season (or "I don't remember"), and a live preview.
export default function WhenStep({ value, onChange }) {
  const t = useT();
  const thisYear = new Date().getFullYear();
  const years = [];
  for (let y = Math.max(thisYear, value.year || thisYear); y >= FIRST_YEAR; y--) years.push(y);
  const preview = readText({ read_season: value.season, read_year: value.year }, t);
  const seasons = [...SEASONS.map((s) => ({ key: s, value: s })), { key: 'none', value: null }];

  return (
    <div className="when-step">
      <h2 className="flow-title">{t('add.when.title')}</h2>
      <p className="flow-note when-optional">{t('add.when.optional')}</p>

      <label className="field">
        <span className="field-label">{t('add.when.year')}</span>
        <span className="select-pill">
          <select value={value.year ?? ''} onChange={(e) => { const y = e.target.value ? Number(e.target.value) : null; onChange((prev) => ({ ...prev, year: y })); }}>
            <option value="">{t('add.when.yearUnknown')}</option>
            {years.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </span>
      </label>

      <fieldset className="field when-season">
        <legend className="field-label">{t('add.when.season')}</legend>
        <div className="chips season-chips" role="radiogroup" aria-label={t('add.when.season')}>
          {seasons.map((s) => (
            <button
              key={s.key} type="button" role="radio" aria-checked={value.season === s.value}
              className={`chip${value.season === s.value ? ' is-on' : ''}`}
              onClick={() => onChange((prev) => ({ ...prev, season: s.value }))}
            >
              {s.value
                ? <><span aria-hidden="true">{SEASON_EMOJI[s.value]}</span> {t(`add.when.seasons.${s.value}`)}</>
                : t('add.when.dontRemember')}
            </button>
          ))}
        </div>
      </fieldset>

      <p className="when-preview" aria-live="polite">{preview || t('add.when.notSet')}</p>
    </div>
  );
}
