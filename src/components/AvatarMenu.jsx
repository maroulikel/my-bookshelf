import { useEffect, useId, useRef, useState } from 'react';
import { useT } from '../i18n/index.jsx';

// Round avatar (Google photo, or the first letter of the name) opening a small menu with the
// person's name, then `items` ([{ key, label, onSelect }], e.g. My profile, Invite friends for
// admins) and "Sign out".
export default function AvatarMenu({ name, email, photoUrl, items = [], onSignOut }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);
  const root = useRef(null);
  const button = useRef(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (e) => { if (!root.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') { setOpen(false); button.current?.focus(); } };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  const initial = (name || email || '?').trim().charAt(0).toUpperCase();
  return (
    <div className="avatar-menu" ref={root}>
      <button
        ref={button}
        type="button"
        className="avatar"
        aria-label={t('menu.account')}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((o) => !o)}
      >
        {photoUrl && !photoFailed
          ? <img src={photoUrl} alt="" referrerPolicy="no-referrer" onError={() => setPhotoFailed(true)} />
          : <span aria-hidden="true">{initial}</span>}
      </button>
      {open && (
        <div className="menu" id={menuId} role="menu">
          <div className="menu-head">
            <div className="menu-name">{name}</div>
            {email && <div className="menu-email">{email}</div>}
          </div>
          {[...items, { key: 'signout', label: t('auth.signOut'), onSelect: onSignOut }].map((item, i) => (
            <button key={item.key} type="button" role="menuitem" className="menu-item" autoFocus={i === 0} onClick={() => { setOpen(false); item.onSelect(); }}>
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
