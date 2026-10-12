import { useState } from 'react';
import { useT } from '../i18n/index.jsx';
import { guessShelfTitles } from '../lib/invites.js';
import Button from './Button.jsx';
import Field, { ChoiceChips } from './Field.jsx';

// The person's name and gender (and, on the profile page, their Google email, which can't be
// changed here). The shelf titles follow from them ("Η βιβλιοθήκη της Μαρίας" / "Maria's bookshelf");
// gender is only asked for the Greek grammar.
// onSubmit({ displayName, gender, shelfTitleEl, shelfTitleEn }) may throw; its message is shown.
export default function ProfileForm({ initialName = '', initialGender = null, email, submitLabel, onSubmit }) {
  const t = useT();
  const [name, setName] = useState(initialName);
  const [gender, setGender] = useState(initialGender);
  const [showError, setShowError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const missing = { name: !name.trim(), gender: !gender };
  const submit = async (e) => {
    e.preventDefault();
    if (saving) return;
    if (missing.name || missing.gender) { setShowError(true); return; }
    setSaving(true);
    setError(null);
    try {
      const displayName = name.trim();
      const titles = guessShelfTitles(displayName, gender);
      await onSubmit({ displayName, gender, shelfTitleEl: titles.el, shelfTitleEn: titles.en });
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
        legend={t('profile.gender')}
        value={gender}
        options={[{ value: 'f', label: t('profile.genders.f') }, { value: 'm', label: t('profile.genders.m') }]}
        onChange={setGender}
        error={showError && missing.gender ? t('profile.genderRequired') : null}
      />
      {email && <Field label={t('profile.email')} value={email} disabled />}
      {error && <p className="flow-error" role="alert">{error}</p>}
      <Button type="submit" variant="primary" aria-busy={saving}>{saving ? t('profile.saving') : submitLabel}</Button>
    </form>
  );
}
