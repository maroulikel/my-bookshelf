import { useT } from '../i18n/index.jsx';
import ProfileForm from '../components/ProfileForm.jsx';

// "/profile": change your name and both shelf titles.
export default function ProfilePage({ me, onSave }) {
  const t = useT();
  return (
    <main className="wrap page page-narrow">
      <div className="page-head"><h1>{t('profile.title')}</h1></div>
      <ProfileForm
        key={me.id}
        initial={{ displayName: me.display_name, shelfTitleEl: me.shelf_title_el, shelfTitleEn: me.shelf_title_en }}
        submitLabel={t('profile.save')}
        onSubmit={onSave}
      />
    </main>
  );
}
