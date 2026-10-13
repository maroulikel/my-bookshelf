import { useEffect, useMemo, useRef, useState } from 'react';
import { APP_NAME } from './config.js';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import TopBar from './components/TopBar.jsx';
import BookDetail from './components/BookDetail.jsx';
import { SignIn, InviteOnly, InviteGate, Welcome, LoadError } from './components/Gate.jsx';
import { activeTab } from './components/Tabs.jsx';
import MyShelfPage from './pages/MyShelfPage.jsx';
import FriendsPage from './pages/FriendsPage.jsx';
import AccountPage from './pages/AccountPage.jsx';
import { useI18n } from './i18n/index.jsx';
import { supabase, configError } from './lib/supabase.js';
import { isMember, loadMemberProfiles, loadShelf, loadFriendsBooks, loadBook, clearSignedUrlCache } from './lib/books.js';
import { deleteBook } from './lib/bookMutations.js';
import AddBookFlow from './components/addbook/AddBookFlow.jsx';
import Toast from './components/Toast.jsx';
import { sortByMostRecentlyRead } from './lib/reading.js';
import { shelfTitle, fromShelfName } from './lib/shelves.js';
import { tokenFromPath, rememberInvite, pendingInvite, forgetInvite, inviteUrl, saveProfile } from './lib/invites.js';

// Error passed back by Supabase/Google in the URL after a failed sign-in, if any.
function signInErrorFromUrl() {
  const params = new URLSearchParams(location.search + '&' + location.hash.slice(1));
  return params.get('error_description');
}

export default function App() {
  const { t, lang } = useI18n();
  const { pathname } = useLocation();
  const navigate = useNavigate();

  // An invite link (/invite/<token>). The token is also kept in storage, so it survives the
  // Google sign-in even if that comes back to another page.
  const linkToken = tokenFromPath(pathname);
  useEffect(() => { if (linkToken) rememberInvite(linkToken); }, [linkToken]);

  // 'starting' → 'signedOut' | 'checking' → 'notMember' | 'member'
  const [status, setStatus] = useState(configError ? 'error' : 'starting');
  const [session, setSession] = useState(null);
  const [profiles, setProfiles] = useState(null);
  const [myBooks, setMyBooks] = useState(null);         // null while loading
  const [friendsBooks, setFriendsBooks] = useState(null);
  const [error, setError] = useState(configError ? 'config' : signInErrorFromUrl());
  const [busy, setBusy] = useState(false);
  const [reloadKey, setReloadKey] = useState(0); // bump to check membership and profiles again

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
        lastRefresh.current = Date.now();
      } catch (e) {
        if (cancelled) return;
        setError(e.message || String(e));
        // Before we're in (membership/profile failed): an error screen. After: the shelf shows the error.
        setStatus((s) => (s === 'member' ? s : 'loadError'));
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, reloadKey]);

  // Friends add books while this stays open (a phone app can sit for days), so look again when
  // the app comes back to the front and when the Friends tab opens. At most once every 30 seconds,
  // quietly: the current books stay on screen until the new ones arrive.
  const lastRefresh = useRef(0);
  const refreshFriends = () => {
    if (status !== 'member' || !friendsBooks || Date.now() - lastRefresh.current < 30000) return;
    lastRefresh.current = Date.now();
    Promise.all([loadMemberProfiles(), loadFriendsBooks(userId)])
      .then(([people, others]) => { setProfiles(people); setFriendsBooks(others); })
      .catch(() => { lastRefresh.current = 0; /* keep what's shown; try again next time */ });
  };
  const refreshFriendsRef = useRef(refreshFriends);
  refreshFriendsRef.current = refreshFriends;
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible') refreshFriendsRef.current(); };
    document.addEventListener('visibilitychange', onVisible);
    addEventListener('focus', onVisible);
    return () => { document.removeEventListener('visibilitychange', onVisible); removeEventListener('focus', onVisible); };
  }, []);
  useEffect(() => { if (pathname === '/friends') refreshFriendsRef.current(); }, [pathname, friendsBooks === null]);

  const me = useMemo(() => profiles?.find((p) => p.id === userId) || null, [profiles, userId]);

  // Already in: an invite link has nothing left to do.
  useEffect(() => { if (status === 'member') forgetInvite(); }, [status]);

  // Page title follows the screen.
  useEffect(() => {
    let title = APP_NAME;
    if (status === 'member' && me) {
      if (!me.onboarded_at) title = `${t('welcome.title')} · ${APP_NAME}`;
      else if (pathname === '/account') title = `${t('account.title')} · ${APP_NAME}`;
      else if (activeTab(pathname).path === '/friends') title = `${t('tabs.friends')} · ${APP_NAME}`;
      else title = shelfTitle(me, lang);
    }
    document.title = title;
  }, [status, me, lang, pathname, t]);

  // pickAccount: let them choose which Google account (invite links), so the right one joins.
  const signIn = async ({ redirectTo, pickAccount = false } = {}) => {
    setBusy(true);
    setError(null);
    const { error: e } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: redirectTo || location.origin + location.pathname + location.search,
        ...(pickAccount ? { queryParams: { prompt: 'select_account' } } : {}),
      },
    });
    if (e) { setError(e.message); setBusy(false); }
  };
  const signOut = async () => {
    clearSignedUrlCache();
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
  const inviteToken = linkToken || (status === 'notMember' ? pendingInvite() : null);
  const signInForInvite = () => signIn({ redirectTo: inviteUrl(inviteToken), pickAccount: true });
  const switchAccount = async () => { await signOut(); await signInForInvite(); };
  const joined = () => {
    forgetInvite();
    navigate('/', { replace: true });
    setReloadKey((k) => k + 1);
  };

  if (status === 'error') return <SignIn onSignIn={() => {}} busy error={errorText} />;
  if (status === 'starting' || status === 'checking') return null; // a split second; avoids flashing the wrong screen
  if ((status === 'signedOut' || status === 'notMember') && inviteToken) {
    return (
      <InviteGate
        token={inviteToken}
        signedIn={status === 'notMember'}
        email={session?.user?.email}
        onSignIn={signInForInvite}
        onSwitchAccount={switchAccount}
        onJoined={joined}
        busy={busy}
      />
    );
  }
  if (status === 'signedOut') return <SignIn onSignIn={() => signIn()} busy={busy} error={errorText} />;
  if (status === 'notMember') return <InviteOnly email={session?.user?.email} onSignOut={signOut} />;
  if (status === 'loadError' || !me) {
    return <LoadError message={status === 'loadError' ? errorText : null} onSignOut={signOut} />;
  }
  if (linkToken) return <Navigate to="/" replace />;

  const reloadProfiles = async () => setProfiles(await loadMemberProfiles());
  if (!me.onboarded_at) {
    return (
      <Welcome
        onSubmit={async (values) => {
          await saveProfile(userId, { ...values, finishWelcome: true });
          await reloadProfiles();
          navigate('/', { replace: true });
        }}
      />
    );
  }
  // Account deleted: the session is gone too; sign out here and go back to the start.
  const accountDeleted = async () => {
    await signOut();
    navigate('/', { replace: true });
  };
  const saveMyProfile = async (values) => {
    await saveProfile(userId, values);
    await reloadProfiles();
    showToast(t('profile.saved'));
  };

  const meta = session?.user?.user_metadata || {};
  const user = { name: me.display_name, email: session?.user?.email, photoUrl: meta.avatar_url || meta.picture };

  return (
    <>
      <TopBar user={user} showTabs={pathname === '/' || pathname === '/friends'} />
      <Routes>
        <Route path="/" element={<MyShelfPage me={me} books={myBooks} error={error} onOpen={openBook} onAdd={() => setFlow({ mode: 'add' })} highlightId={highlightId} />} />
        <Route path="/friends" element={<FriendsPage me={me} profiles={profiles} books={friendsBooks} error={error} onOpen={openBook} />} />
        <Route
          path="/account"
          element={(
            <AccountPage
              me={me}
              email={session?.user?.email}
              onSave={saveMyProfile}
              onToast={showToast}
              onMembersChanged={() => setReloadKey((k) => k + 1)}
              onSignOut={signOut}
              onDeleted={accountDeleted}
            />
          )}
        />
        <Route path="/profile" element={<Navigate to="/account" replace />} />
        <Route path="/invites" element={<Navigate to="/account" replace />} />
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
