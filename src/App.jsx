import { useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import TopBar from './components/TopBar.jsx';
import BookDetail from './components/BookDetail.jsx';
import { SignIn, InviteOnly, LoadError } from './components/Gate.jsx';
import { activeTab } from './components/Tabs.jsx';
import MyShelfPage from './pages/MyShelfPage.jsx';
import FriendsPage from './pages/FriendsPage.jsx';
import { useI18n } from './i18n/index.jsx';
import { supabase, configError } from './lib/supabase.js';
import { isMember, loadMemberProfiles, loadShelf, loadFriendsBooks, loadBook, saveLanguage, clearSignedUrlCache } from './lib/books.js';
import { deleteBook } from './lib/bookMutations.js';
import AddBookFlow from './components/addbook/AddBookFlow.jsx';
import Toast from './components/Toast.jsx';
import { sortByMostRecentlyRead } from './lib/reading.js';
import { shelfTitle, fromShelfName } from './lib/shelves.js';

// Error passed back by Supabase/Google in the URL after a failed sign-in, if any.
function signInErrorFromUrl() {
  const params = new URLSearchParams(location.search + '&' + location.hash.slice(1));
  return params.get('error_description');
}

export default function App() {
  const { t, lang, setLang } = useI18n();
  const { pathname } = useLocation();

  // 'starting' → 'signedOut' | 'checking' → 'notMember' | 'member'
  const [status, setStatus] = useState(configError ? 'error' : 'starting');
  const [session, setSession] = useState(null);
  const [profiles, setProfiles] = useState(null);
  const [myBooks, setMyBooks] = useState(null);         // null while loading
  const [friendsBooks, setFriendsBooks] = useState(null);
  const [error, setError] = useState(configError ? 'config' : signInErrorFromUrl());
  const [busy, setBusy] = useState(false);
  const languageAppliedFor = useRef(null);

  // Follow the sign-in state.
  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      if (!data.session) setStatus('signedOut');
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      if (!s) setStatus('signedOut');
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  // Signed in: is this account a member? Then load profiles and both shelves.
  const userId = session?.user?.id;
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    (async () => {
      setStatus('checking');
      try {
        if (!(await isMember())) { if (!cancelled) setStatus('notMember'); return; }
        if (cancelled) return;
        setMyBooks(null);
        setFriendsBooks(null);
        const people = await loadMemberProfiles();
        if (cancelled) return;
        setProfiles(people);
        setError(null); // drop any earlier sign-in error now that we're in
        setStatus('member');
        const [mine, others] = await Promise.all([loadShelf(userId, userId), loadFriendsBooks(userId)]);
        if (cancelled) return;
        setMyBooks(sortByMostRecentlyRead(mine));
        setFriendsBooks(others);
      } catch (e) {
        if (cancelled) return;
        setError(e.message || String(e));
        // Before we're in (membership/profile failed): an error screen. After: the shelf shows the error.
        setStatus((s) => (s === 'member' ? s : 'loadError'));
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  const me = useMemo(() => profiles?.find((p) => p.id === userId) || null, [profiles, userId]);

  // Signed in: the language comes from the profile (once per sign-in; after that, the switch rules).
  useEffect(() => {
    if (me?.ui_language && languageAppliedFor.current !== me.id) {
      languageAppliedFor.current = me.id;
      if (me.ui_language !== lang) setLang(me.ui_language);
    }
  }, [me, lang, setLang]);

  const changeLanguage = async (next) => {
    setProfiles((ps) => ps?.map((p) => (p.id === userId ? { ...p, ui_language: next } : p)));
    // The switch is instant; saving to the profile (so it follows you to other devices)
    // happens in the background, with one retry.
    try {
      await saveLanguage(userId, next);
    } catch {
      try { await saveLanguage(userId, next); } catch (e) { console.warn('Could not save the language to the profile:', e); }
    }
  };

  // Page title follows the screen and the language.
  useEffect(() => {
    let title = t('app.name');
    if (status === 'member' && me) {
      title = activeTab(pathname).path === '/friends'
        ? `${t('tabs.friends')} · ${t('app.name')}`
        : shelfTitle(me, lang);
    }
    document.title = title;
  }, [status, me, lang, pathname, t]);

  const signIn = async () => {
    setBusy(true);
    setError(null);
    const { error: e } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: location.origin + location.pathname + location.search },
    });
    if (e) { setError(e.message); setBusy(false); }
  };
  const signOut = async () => {
    clearSignedUrlCache();
    languageAppliedFor.current = null;
    setProfiles(null);
    setMyBooks(null);
    setFriendsBooks(null);
    await supabase.auth.signOut();
  };

  // ----- Detail view, with #book-id deep links (on either tab) -----
  const [openId, setOpenId] = useState(() => decodeURIComponent(location.hash.slice(1)) || null);
  const lastTrigger = useRef(null);
  useEffect(() => {
    const onHash = () => setOpenId(decodeURIComponent(location.hash.slice(1)) || null);
    addEventListener('hashchange', onHash);
    return () => removeEventListener('hashchange', onHash);
  }, []);
  // Opening a book adds a history entry, so the phone's back gesture / button (and the browser's
  // Back) return to the shelf instead of leaving the site.
  const openBook = (id, trigger) => {
    lastTrigger.current = trigger || null;
    history.pushState({ ...history.state, book: id }, '', `${location.pathname}${location.search}#${id}`);
    setOpenId(id);
  };
  const closeBook = () => {
    if (location.hash) {
      // Opened from the shelf: step back to it. Opened from a shared link: just drop the #id.
      if (history.state?.book) history.back();
      else history.replaceState(history.state, '', location.pathname + location.search);
    }
    setOpenId(null);
  };
  const openBookData = useMemo(
    () => [...(myBooks || []), ...(friendsBooks || [])].find((b) => b.id === openId) || null,
    [myBooks, friendsBooks, openId],
  );
  const owner = openBookData && openBookData.owner_id !== userId
    ? profiles?.find((p) => p.id === openBookData.owner_id) : null;

  // ----- Add / edit / delete my own books -----
  const [flow, setFlow] = useState(null);         // null | { mode: 'add' | 'edit' | 'back', book? }
  const [toast, setToast] = useState(null);       // { id, text }
  const [highlightId, setHighlightId] = useState(null);
  const showToast = (text) => setToast({ id: Date.now(), text });

  const bookSaved = async (id) => {
    const mode = flow.mode;
    setFlow(null);
    try {
      const fresh = await loadBook(userId, id);
      setMyBooks((books) => sortByMostRecentlyRead([...(books || []).filter((b) => b.id !== id), fresh]));
    } catch { /* it's saved; the next load will show it */ }
    if (mode === 'add') {
      showToast(t('shelf.added'));
      setHighlightId(id);
      // Bring the new book into view once it's on the shelf.
      requestAnimationFrame(() => requestAnimationFrame(() => {
        document.querySelector(`[data-book-id="${id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }));
      setTimeout(() => setHighlightId((h) => (h === id ? null : h)), 2600);
    } else {
      showToast(t('shelf.updated'));
    }
  };
  const removeBook = async (book) => {
    await deleteBook({ userId, book });
    setMyBooks((books) => (books || []).filter((b) => b.id !== book.id));
    showToast(t('shelf.deleted'));
  };
  const ownActions = openBookData && openBookData.owner_id === userId ? {
    onEdit: (b) => setFlow({ mode: 'edit', book: b }),
    onAddBack: (b) => setFlow({ mode: 'back', book: b }),
    onDelete: removeBook,
  } : null;

  // ----- Screens -----
  const errorText = error === 'config' ? t('auth.missingConfig') : error;
  if (status === 'error') return <SignIn onSignIn={() => {}} busy error={errorText} />;
  if (status === 'starting' || status === 'checking') return null; // a split second; avoids flashing the wrong screen
  if (status === 'signedOut') return <SignIn onSignIn={signIn} busy={busy} error={errorText} />;
  if (status === 'notMember') return <InviteOnly email={session?.user?.email} onSignOut={signOut} />;
  if (status === 'loadError' || !me) {
    return <LoadError message={status === 'loadError' ? errorText : null} onSignOut={signOut} />;
  }

  const meta = session?.user?.user_metadata || {};
  const user = { name: me.display_name, email: session?.user?.email, photoUrl: meta.avatar_url || meta.picture };

  return (
    <>
      <TopBar user={user} onLanguageChange={changeLanguage} onSignOut={signOut} />
      <Routes>
        <Route path="/" element={<MyShelfPage me={me} books={myBooks} error={error} onOpen={openBook} onAdd={() => setFlow({ mode: 'add' })} highlightId={highlightId} />} />
        <Route path="/friends" element={<FriendsPage me={me} profiles={profiles} books={friendsBooks} error={error} onOpen={openBook} />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <BookDetail
        book={openBookData}
        fromShelf={owner ? fromShelfName(owner, lang) : null}
        actions={ownActions}
        onClose={closeBook}
        returnFocusTo={lastTrigger}
      />
      {flow && (
        <AddBookFlow
          key={flow.mode + (flow.book?.id || '')}
          mode={flow.mode}
          book={flow.book}
          userId={userId}
          onClose={() => setFlow(null)}
          onSaved={bookSaved}
        />
      )}
      <Toast toast={toast} onDone={() => setToast(null)} />
    </>
  );
}
