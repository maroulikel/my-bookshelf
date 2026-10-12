import { useState } from 'react';
import { useT } from '../i18n/index.jsx';
import { guessShelfTitles } from '../lib/invites.js';
import Button from './Button.jsx';
import Field from './Field.jsx';

// Name and both shelf titles (Greek needs the genitive, so both are shown to check and edit).
// `guess`: the titles follow the name as it's typed (welcome screen), until a title is edited.
// onSubmit({ displayName, shelfTitleEl, shelfTitleEn }) may throw; its message is shown.
export default function ProfileForm({ initial, guess = false, submitLabel, onSubmit }) {
  const t = useT();
  const [name, setName] = useState(initial.displayName || '');
  const [titles, setTitles] = useState(() => {
    const g = guessShelfTitles(initial.displayName);
    return { el: initial.shelfTitleEl || (guess ? g.el : ''), en: initial.shelfTitleEn || (guess ? g.en : '') };
  });
  const [edited, setEdited] = useState({ el: !guess, en: !guess });
  const [showErrors, setShowErrors] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const changeName = (value) => {
    setName(value);
    if (!guess) return;
    const g = guessShelfTitles(value);
    setTitles((cur) => ({ el: edited.el ? cur.el : g.el, en: edited.en ? cur.en : g.en }));
  };
  const changeTitle = (lang, value) => {
    setTitles((cur) => ({ ...cur, [lang]: value }));
    setEdited((cur) => ({ ...cur, [lang]: true }));
  };

  const missing = { name: !name.trim(), el: !titles.el.trim(), en: !titles.en.trim() };
  const submit = async (e) => {
    e.preventDefault();
    if (saving) return;
    if (missing.name || missing.el || missing.en) { setShowErrors(true); return; }
    setSaving(true);
    setError(null);
    try {
      await onSubmit({ displayName: name.trim(), shelfTitleEl: titles.el.trim(), shelfTitleEn: titles.en.trim() });
    } catch (err) {
      setError(t('profile.error', { message: err.message || String(err) }));
    } finally {
      setSaving(false);
    }
  };
  const err = (k) => (showErrors && missing[k] ? t('profile.required') : null);

  return (
    <form className="profile-form" onSubmit={submit} noValidate>
      <Field label={t('profile.name')} value={name} onChange={(e) => changeName(e.target.value)} maxLength={40} autoComplete="given-name" error={err('name')} />
      <Field label={t('profile.shelfEl')} hint={t('profile.shelfElHint')} value={titles.el} onChange={(e) => changeTitle('el', e.target.value)} maxLength={80} lang="el" error={err('el')} />
      <Field label={t('profile.shelfEn')} hint={t('profile.shelfEnHint')} value={titles.en} onChange={(e) => changeTitle('en', e.target.value)} maxLength={80} lang="en" error={err('en')} />
      {error && <p className="flow-error" role="alert">{error}</p>}
      <Button type="submit" variant="primary" aria-busy={saving}>{saving ? t('profile.saving') : submitLabel}</Button>
    </form>
  );
}
