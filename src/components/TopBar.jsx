import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { APP_NAME } from '../config.js';
import Logo from './Logo.jsx';
import Avatar from './Avatar.jsx';
import Tabs from './Tabs.jsx';

// App header (name left, avatar right, opening the account page) with the two main tabs
// underneath (only on the shelves; the account page has no tabs).
// Desktop: header and tabs both stay at the top. Phones: the header scrolls away and the
// tabs become a sticky, full-width segmented control. A thin border appears once scrolled.
export default function TopBar({ user, showTabs = true }) {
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
          <Link to="/" className="brand" aria-label={APP_NAME}><Logo /></Link>
          <div className="appbar-actions">
            <Avatar name={user.name} email={user.email} photoUrl={user.photoUrl} />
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
