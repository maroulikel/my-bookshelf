import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useT } from '../i18n/index.jsx';

// Round avatar (Google photo, or the first letter of the name) linking to the account page.
export default function Avatar({ name, email, photoUrl }) {
  const t = useT();
  const { pathname } = useLocation();
  const [photoFailed, setPhotoFailed] = useState(false);
  const initial = (name || email || '?').trim().charAt(0).toUpperCase();
  return (
    <Link to="/account" className="avatar" aria-label={t('account.title')} aria-current={pathname === '/account' ? 'page' : undefined}>
      <span className="avatar-face">
        {photoUrl && !photoFailed
          ? <img src={photoUrl} alt="" referrerPolicy="no-referrer" onError={() => setPhotoFailed(true)} />
          : <span aria-hidden="true">{initial}</span>}
      </span>
    </Link>
  );
}
