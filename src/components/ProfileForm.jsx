import { useState } from 'react';
import { useT } from '../i18n/index.jsx';
import { guessShelfTitles } from '../lib/invites.js';
import Button from './Button.jsx';
import Field, { ChoiceChips } from './Field.jsx';

// The person's name and pronouns (and, on the account page, their Google email, which can't be
// changed here). The shelf titles follow from them ("Η βιβλιοθήκη της Μαρίας" / "Maria's bookshelf").
// onSubmit({ displayName, pronouns, shelfTitleEl, shelfTitleEn }) may throw; its message is shown.
export default function ProfileForm({ initialName = '', initialPronouns = null, email, submitLabel, onSubmit }) {
  const t = useT();
  const [name, setName] = useState(initialName);
  const [pronouns, setPronouns] = useState(initialPronouns);
  const [showError, setShowError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const missing = { name: !name.trim(), pronouns: !pronouns };
  const submit = async (e) => {
    e.preventDefault();
    if (saving) return;
    if (missing.name || missing.pronouns) { setShowError(true); return; }
    setSaving(true);
    setError(null);
    try {
      const displayName = name.trim();
      const titles = guessShelfTitles(displayName, pronouns);
      await onSubmit({ displayName, pronouns, shelfTitleEl: titles.el, shelfTitleEn: titles.en });
    } catch (err) {
      setError(t('profile.error', { message: err.message || String(err) }));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="profile-form" onSubmit={submit} noValidate>
      <Field
        label={t('profile.name')}
        value={name}
        onChange={(e) => setName(e.target.value)}
        maxLength={40}
        autoComplete="given-name"
        error={showError && missing.name ? t('profile.required') : null}
      />
      <ChoiceChips
        legend={t('profile.pronouns')}
        value={pronouns}
        options={['she', 'he', 'they'].map((p) => ({ value: p, label: t(`profile.pronounOptions.${p}`) }))}
        onChange={setPronouns}
        error={showError && missing.pronouns ? t('profile.pronounsRequired') : null}
      />
      {email && <Field label={t('profile.email')} value={email} disabled />}
      {error && <p className="flow-error" role="alert">{error}</p>}
      <Button type="submit" variant="primary" aria-busy={saving}>{saving ? t('profile.saving') : submitLabel}</Button>
    </form>
  );
}
