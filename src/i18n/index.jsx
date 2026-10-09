import { createContext, useCallback, useContext, useEffect, useMemo } from 'react';
import el from './el.json';
import en from './en.json';

// All UI text goes through here. Book data (titles, authors, summaries) is never translated.

// The app is in Greek only. en.json stays as a fallback for any text missing in Greek.
const DICTS = { el, en };
const LANG = 'el';

function lookup(dict, key) {
  return key.split('.').reduce((node, part) => (node == null ? node : node[part]), dict);
}

function interpolate(text, vars) {
  return text.replace(/\{(\w+)\}/g, (m, name) => (vars && name in vars ? String(vars[name]) : m));
}

const I18nContext = createContext(null);

export function I18nProvider({ children }) {
  const lang = LANG;
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);

  const t = useCallback((key, vars) => {
    const dict = DICTS[lang];
    let text;
    if (vars && typeof vars.count === 'number') {
      // Plurals: books.count -> books.count_one / books.count_other, per the language's rules.
      const form = new Intl.PluralRules(lang).select(vars.count);
      text = lookup(dict, `${key}_${form}`) ?? lookup(dict, `${key}_other`);
    }
    text ??= lookup(dict, key) ?? lookup(DICTS.en, key);
    if (typeof text !== 'string') return key;
    return interpolate(text, vars);
  }, [lang]);

  const value = useMemo(() => ({ lang, t }), [lang, t]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside <I18nProvider>');
  return ctx;
}

export function useT() {
  return useI18n().t;
}
