import { LANGS, useI18n } from '../i18n/index.jsx';

// ΕΛ | EN text toggle. `onChange` lets the signed-in app also save the choice to the profile.
export default function LangSwitch({ onChange }) {
  const { lang, setLang, t } = useI18n();
  const choose = (next) => {
    if (next === lang) return;
    setLang(next);
    onChange?.(next);
  };
  return (
    <div className="lang-switch" role="group" aria-label={t('lang.switchLabel')}>
      {LANGS.map((code, i) => (
        <span key={code} className="lang-item">
          {i > 0 && <span className="lang-sep" aria-hidden="true">|</span>}
          <button
            type="button"
            lang={code}
            className={code === lang ? 'is-active' : undefined}
            aria-pressed={code === lang}
            aria-label={t(`lang.${code}Name`)}
            onClick={() => choose(code)}
          >
            {t(`lang.${code}`)}
          </button>
        </span>
      ))}
    </div>
  );
}
