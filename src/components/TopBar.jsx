import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { APP_NAME } from '../config.js';
import { useT } from '../i18n/index.jsx';
import AvatarMenu from './AvatarMenu.jsx';
import Tabs from './Tabs.jsx';

// App header (name left, avatar right) with the two main tabs underneath (only on the shelves;
// pages like the profile or invites have no tabs). The avatar menu has My profile for everyone
// and Invite friends for admins.
// Desktop: header and tabs both stay at the top. Phones: the header scrolls away and the
// tabs become a sticky, full-width segmented control. A thin border appears once scrolled.
export default function TopBar({ user, isAdmin, showTabs = true, onSignOut }) {
  const t = useT();
  const navigate = useNavigate();
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    addEventListener('scroll', onScroll, { passive: true });
    return () => removeEventListener('scroll', onScroll);
  }, []);

  const items = [
    { key: 'profile', label: t('menu.profile'), onSelect: () => navigate('/profile') },
    ...(isAdmin ? [{ key: 'invites', label: t('menu.invites'), onSelect: () => navigate('/invites') }] : []),
  ];

  return (
    <>
      <header className="appbar">
        <div className="wrap appbar-inner">
          <Link to="/" className="brand">{APP_NAME}</Link>
          <div className="appbar-actions">
            <AvatarMenu name={user.name} email={user.email} photoUrl={user.photoUrl} items={items} onSignOut={onSignOut} />
          </div>
        </div>
      </header>
      {showTabs && (
        <nav className={`tabs-bar${scrolled ? ' is-scrolled' : ''}`}>
          <div className="wrap"><Tabs /></div>
        </nav>
      )}
    </>
  );
}
