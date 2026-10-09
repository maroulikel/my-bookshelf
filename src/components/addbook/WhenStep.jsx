import { useT } from '../../i18n/index.jsx';
import { SEASON_EMOJI, readText } from '../../lib/reading.js';
import Button from '../Button.jsx';

const SEASONS = ['spring', 'summer', 'autumn', 'winter'];
const FIRST_YEAR = 2000;

// When did you read it? Entirely optional: season chips (or "I don't remember"), an optional
// year, a live preview, and "Skip this step".
export default function WhenStep({ value, onChange, onSkip }) {
  const t = useT();
  const thisYear = new Date().getFullYear();
  const years = [];
  for (let y = Math.max(thisYear, value.year || thisYear); y >= FIRST_YEAR; y--) years.push(y);
  const preview = readText({ read_season: value.season, read_year: value.year }, t);

  return (
    <div className="when-step">
      <h2 className="flow-title">{t('add.when.title')}</h2>
      <p className="flow-note when-optional">{t('add.when.optional')}</p>
      <div className="chips" role="radiogroup" aria-label={t('add.when.season')}>
        {SEASONS.map((s) => (
          <button
            key={s} type="button" role="radio" aria-checked={value.season === s}
            className={`chip${value.season === s ? ' is-on' : ''}`}
            onClick={() => onChange((prev) => ({ ...prev, season: s }))}
          >
            <span aria-hidden="true">{SEASON_EMOJI[s]}</span> {t(`add.when.seasons.${s}`)}
          </button>
        ))}
        <button
          type="button" role="radio" aria-checked={value.season === null}
          className={`chip${value.season === null ? ' is-on' : ''}`}
          onClick={() => onChange((prev) => ({ ...prev, season: null }))}
        >
          {t('add.when.dontRemember')}
        </button>
      </div>

      <label className="field">
        <span className="field-label">{t('add.when.year')}</span>
        <span className="select-pill">
          <select value={value.year ?? ''} onChange={(e) => { const y = e.target.value ? Number(e.target.value) : null; onChange((prev) => ({ ...prev, year: y })); }}>
            <option value="">{t('add.when.yearUnknown')}</option>
            {years.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </span>
      </label>

      <p className="when-preview" aria-live="polite">{preview || t('add.when.notSet')}</p>

      {onSkip && (
        <div className="skip">
          <Button variant="link" onClick={onSkip}>{t('add.when.skip')}</Button>
        </div>
      )}
    </div>
  );
}
