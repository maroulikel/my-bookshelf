import { useT } from '../../i18n/index.jsx';
import { SEASON_EMOJI, readText } from '../../lib/reading.js';

const SEASONS = ['spring', 'summer', 'autumn', 'winter'];
const FIRST_YEAR = 2000;

// When did you read it? Four season chips (+ "I don't remember"), a year, and a live preview.
export default function WhenStep({ value, onChange }) {
  const t = useT();
  const thisYear = new Date().getFullYear();
  const years = [];
  for (let y = Math.max(thisYear, value.year || thisYear); y >= FIRST_YEAR; y--) years.push(y);

  return (
    <div className="when-step">
      <h2 className="flow-title">{t('add.when.title')}</h2>
      <div className="chips" role="radiogroup" aria-label={t('add.when.season')}>
        {SEASONS.map((s) => (
          <button
            key={s} type="button" role="radio" aria-checked={value.season === s}
            className={`chip${value.season === s ? ' is-on' : ''}`}
            onClick={() => onChange({ ...value, season: s })}
          >
            <span aria-hidden="true">{SEASON_EMOJI[s]}</span> {t(`add.when.seasons.${s}`)}
          </button>
        ))}
        <button
          type="button" role="radio" aria-checked={value.season === null}
          className={`chip${value.season === null ? ' is-on' : ''}`}
          onClick={() => onChange({ ...value, season: null })}
        >
          {t('add.when.dontRemember')}
        </button>
      </div>

      <label className="field">
        <span className="field-label">{t('add.when.year')}</span>
        <span className="select-pill">
          <select value={value.year} onChange={(e) => onChange({ ...value, year: Number(e.target.value) })}>
            {years.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </span>
      </label>

      <p className="when-preview" aria-live="polite">
        {readText({ read_season: value.season, read_year: value.year }, t)}
      </p>
    </div>
  );
}
