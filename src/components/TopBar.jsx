import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useT } from '../i18n/index.jsx';
import LangSwitch from './LangSwitch.jsx';
import AvatarMenu from './AvatarMenu.jsx';
import Tabs from './Tabs.jsx';

// App header (name left; ΕΛ|EN and avatar right) with the two main tabs underneath.
// Desktop: header and tabs both stay at the top. Phones: the header scrolls away and the
// tabs become a sticky, full-width segmented control. A thin border appears once scrolled.
export default function TopBar({ user, onLanguageChange, onSignOut }) {
  const t = useT();
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    addEventListener('scroll', onScroll, { passive: true });
    return () => removeEventListener('scroll', onScroll);
  }, []);

  return (
    <>
      <header className="appbar">
        <div className="wrap appbar-inner">
          <Link to="/" className="brand">{t('app.name')}</Link>
          <div className="appbar-actions">
            <LangSwitch onChange={onLanguageChange} />
            <AvatarMenu name={user.name} email={user.email} photoUrl={user.photoUrl} onSignOut={onSignOut} />
          </div>
        </div>
      </header>
      <nav className={`tabs-bar${scrolled ? ' is-scrolled' : ''}`}>
        <div className="wrap"><Tabs /></div>
      </nav>
    </>
  );
}
