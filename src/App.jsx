import { useEffect, useMemo, useRef, useState } from 'react';
import Header from './components/Header.jsx';
import BookGrid from './components/BookGrid.jsx';
import BookDetail from './components/BookDetail.jsx';
import { SignIn, InviteOnly } from './components/Gate.jsx';
import { supabase, configError } from './lib/supabase.js';
import { isMember, loadProfile, loadShelf, clearSignedUrlCache } from './lib/books.js';
import { sortByMostRecentlyRead } from './lib/reading.js';

// Error passed back by Supabase/Google in the URL after a failed sign-in, if any.
function signInErrorFromUrl() {
  const params = new URLSearchParams(location.search + '&' + location.hash.slice(1));
  return params.get('error_description');
}

export default function App() {
  // 'starting' → 'signedOut' | 'checking' → 'notMember' | 'member'
  const [status, setStatus] = useState(configError ? 'error' : 'starting');
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [books, setBooks] = useState(null); // null while loading
  const [error, setError] = useState(configError || signInErrorFromUrl());
  const [busy, setBusy] = useState(false);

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

  // Signed in: is this account a member? Then load the profile and shelf.
  const userId = session?.user?.id;
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    (async () => {
      setStatus('checking');
      try {
        if (!(await isMember())) { if (!cancelled) setStatus('notMember'); return; }
        if (cancelled) return;
        setStatus('member');
        setError(null); // drop any earlier sign-in error now that we're in
        setBooks(null);
        const [p, shelf] = await Promise.all([loadProfile(userId), loadShelf(userId, userId)]);
        if (cancelled) return;
        setProfile(p);
        setBooks(sortByMostRecentlyRead(shelf));
      } catch (e) {
        if (!cancelled) setError(e.message || String(e));
      }
    })();
    return () => { cancelled = true; };
  }, [userId]);

  // Page title = the signed-in person's shelf title.
  useEffect(() => {
    document.title = status === 'member' && profile?.shelf_title ? profile.shelf_title : 'My Bookshelf';
  }, [status, profile]);

  const signIn = async () => {
    setBusy(true);
    setError(null);
    const { error: e } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: location.origin + location.pathname },
    });
    if (e) { setError(e.message); setBusy(false); }
  };
  const signOut = async () => {
    clearSignedUrlCache();
    setProfile(null);
    setBooks(null);
    await supabase.auth.signOut();
  };

  // ----- Detail view, with #book-id deep links -----
  const [openId, setOpenId] = useState(() => decodeURIComponent(location.hash.slice(1)) || null);
  const lastTrigger = useRef(null);
  useEffect(() => {
    const onHash = () => setOpenId(decodeURIComponent(location.hash.slice(1)) || null);
    addEventListener('hashchange', onHash);
    return () => removeEventListener('hashchange', onHash);
  }, []);
  const openBook = (id, trigger) => {
    lastTrigger.current = trigger || null;
    history.replaceState(null, '', `#${id}`);
    setOpenId(id);
  };
  const closeBook = () => {
    history.replaceState(null, '', location.pathname + location.search);
    setOpenId(null);
  };
  const openBookData = useMemo(() => books?.find((b) => b.id === openId) || null, [books, openId]);

  // ----- Screens -----
  if (status === 'error') return <SignIn onSignIn={() => {}} busy error={error} />;
  if (status === 'starting' || status === 'checking') return null; // a split second; avoids flashing the wrong screen
  if (status === 'signedOut') return <SignIn onSignIn={signIn} busy={busy} error={error} />;
  if (status === 'notMember') return <InviteOnly email={session?.user?.email} onSignOut={signOut} />;

  const count = books?.length;
  return (
    <>
      <Header
        title={profile?.shelf_title || <span className="skel-text" aria-label="Loading" />}
        subtitle={count == null ? <span className="skel-text" /> : `${count} ${count === 1 ? 'book' : 'books'}`}
        onSignOut={signOut}
      />
      <main className="wrap" tabIndex={-1}>
        {error ? <p className="empty" role="alert">Something went wrong loading the books: {error}</p>
          : <BookGrid books={books || []} loading={books == null} onOpen={openBook} />}
      </main>
      <BookDetail book={openBookData} onClose={closeBook} returnFocusTo={lastTrigger} />
    </>
  );
}
