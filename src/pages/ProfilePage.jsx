import { useT } from '../i18n/index.jsx';
import ProfileForm from '../components/ProfileForm.jsx';

// "/profile": your name (which also names your shelf) and your Google email.
export default function ProfilePage({ me, email, onSave }) {
  const t = useT();
  return (
    <main className="wrap page page-narrow">
      <div className="page-head"><h1>{t('profile.title')}</h1></div>
      <ProfileForm
        key={me.id}
        initialName={me.display_name || ''}
        initialGender={me.gender}
        email={email}
        submitLabel={t('profile.save')}
        onSubmit={onSave}
      />
    </main>
  );
}
