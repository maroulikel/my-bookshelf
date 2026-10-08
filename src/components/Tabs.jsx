import { useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useT } from '../i18n/index.jsx';

export const TABS = [
  { path: '/', key: 'tabs.mine', id: 'tab-mine' },
  { path: '/friends', key: 'tabs.friends', shortKey: 'tabs.friendsShort', id: 'tab-friends' },
];
export const TABPANEL_ID = 'shelf-panel';

export function activeTab(pathname) {
  return TABS.find((tab) => tab.path !== '/' && pathname.startsWith(tab.path)) || TABS[0];
}

// Two main tabs, each with its own URL. Keyboard: ←/→ (and Home/End) move between tabs.
export default function Tabs() {
  const t = useT();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const refs = useRef([]);
  const current = activeTab(pathname);

  const go = (index) => {
    const tab = TABS[(index + TABS.length) % TABS.length];
    if (tab !== current) navigate(tab.path);
    refs.current[TABS.indexOf(tab)]?.focus();
  };
  const onKeyDown = (e, i) => {
    const moves = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: TABS.length - 1 };
    if (e.key in moves) { e.preventDefault(); go(moves[e.key]); }
  };

  return (
    <div className="tabs" role="tablist" aria-label={t('tabs.label')}>
      {TABS.map((tab, i) => {
        const selected = tab === current;
        return (
          <a
            key={tab.path}
            ref={(el) => { refs.current[i] = el; }}
            id={tab.id}
            href={tab.path}
            role="tab"
            aria-selected={selected}
            aria-controls={TABPANEL_ID}
            tabIndex={selected ? 0 : -1}
            className={selected ? 'tab is-active' : 'tab'}
            onClick={(e) => { e.preventDefault(); if (!selected) navigate(tab.path); }}
            onKeyDown={(e) => onKeyDown(e, i)}
          >
            {tab.shortKey
              ? <><span className="tab-full">{t(tab.key)}</span><span className="tab-short">{t(tab.shortKey)}</span></>
              : t(tab.key)}
          </a>
        );
      })}
    </div>
  );
}
