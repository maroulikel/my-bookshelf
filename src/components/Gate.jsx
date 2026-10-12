// Full-page screens shown before the bookshelf: signed out, and signed in without an invite.
import { useT } from '../i18n/index.jsx';
import { useEffect, useState } from 'react';
import Button from './Button.jsx';
import ProfileForm from './ProfileForm.jsx';
import { APP_NAME, APP_NAME_AFTER_SE } from '../config.js';
import { adminName, inviteInfo, redeemInvite } from '../lib/invites.js';

const GoogleLogo = () => (
  <svg viewBox="0 0 48 48" aria-hidden="true" width="18" height="18">
    <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
    <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
    <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
    <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
  </svg>
);

function GateLayout({ children }) {
  return (
    <>
      <section className="gate wrap">{children}</section>
    </>
  );
}

export function SignIn({ onSignIn, busy, error }) {
  const t = useT();
  return (
    <GateLayout>
      <h1>{APP_NAME}</h1>
      <p className="subtitle">{t('auth.tagline')}</p>
      <Button variant="google" onClick={onSignIn} disabled={busy}>
        <GoogleLogo /> {t('auth.continueWithGoogle')}
      </Button>
      {error && <p className="gate-note" role="alert">{error}</p>}
    </GateLayout>
  );
}

export function InviteOnly({ email, onSignOut }) {
  const t = useT();
  // "Ask {admin} for one", with the admin's own name from the database.
  const [admin, setAdmin] = useState('');
  useEffect(() => { adminName().then(setAdmin, () => {}); }, []);
  return (
    <GateLayout>
      <h1>{APP_NAME}</h1>
      <p className="gate-text">{admin ? t('auth.inviteOnlyAsk', { name: admin }) : t('auth.inviteOnly')}</p>
      {email && <p className="gate-note">{t('auth.signedInAs', { email })}</p>}
      <Button variant="link" onClick={onSignOut}>{t('auth.signOut')}</Button>
    </GateLayout>
  );
}

// An invite link (/invite/<token>): who sent it, then "Continue with Google"; once signed in,
// which account they're using and "Accept invite" (or switch to another Google account), so a
// work account doesn't join by mistake. A link that no longer works says who to ask instead.
//   onSignIn(): Google sign-in coming back here;  onSwitchAccount(): sign out and sign in again
//   onJoined(): they're in (joined now, or were a member already)
export function InviteGate({ token, signedIn, email, onSignIn, onSwitchAccount, onJoined, busy }) {
  const t = useT();
  const [info, setInfo] = useState(null);       // { status, inviter } | { error }
  const [joining, setJoining] = useState(false);
  const [result, setResult] = useState(null);   // a redeem result that isn't "in"

  useEffect(() => {
    let cancelled = false;
    inviteInfo(token).then((i) => { if (!cancelled) setInfo(i); }, (e) => { if (!cancelled) setInfo({ error: e.message || String(e) }); });
    return () => { cancelled = true; };
  }, [token]);

  const accept = async () => {
    if (joining) return;
    setJoining(true);
    try {
      const r = await redeemInvite(token);
      if (r === 'joined' || r === 'already_member') { onJoined(); return; }
      setResult(r);
    } catch (e) {
      setInfo({ error: e.message || String(e) });
    } finally {
      setJoining(false);
    }
  };

  const inviter = info?.inviter;
  const invalid = result || (info && !info.error && info.status !== 'valid');
  return (
    <GateLayout>
      <h1>{APP_NAME}</h1>
      {!info ? (
        <p className="gate-note" role="status">{t('invite.checking')}</p>
      ) : info.error ? (
        <p className="gate-text" role="alert">{t('invite.error', { message: info.error })}</p>
      ) : invalid ? (
        <p className="gate-text" role="alert">{inviter ? t('invite.invalid', { name: inviter }) : t('invite.invalidNoName')}</p>
      ) : (
        <>
          <p className="gate-text">{inviter ? t('invite.intro', { name: inviter, in: APP_NAME_AFTER_SE }) : t('invite.introNoName', { in: APP_NAME_AFTER_SE })}</p>
          {!signedIn ? (
            <Button variant="google" onClick={onSignIn} disabled={busy}>
              <GoogleLogo /> {t('auth.continueWithGoogle')}
            </Button>
          ) : (
            <>
              <p className="gate-note">{t('invite.signedInAs', { email })}</p>
              <div className="gate-actions">
                <Button variant="primary" onClick={accept} aria-busy={joining}>{joining ? t('invite.accepting') : t('invite.accept')}</Button>
              </div>
              <p className="gate-note">{t('invite.notYou')}</p>
              <Button variant="link" onClick={onSwitchAccount}>{t('invite.otherAccount')}</Button>
            </>
          )}
        </>
      )}
      {invalid && signedIn && <Button variant="link" onClick={onSwitchAccount}>{t('invite.otherAccount')}</Button>}
    </GateLayout>
  );
}

// First time in, right after joining: one screen with their name and shelf titles, then their
// (empty) shelf.
export function Welcome({ profile, onSubmit }) {
  const t = useT();
  return (
    <GateLayout>
      <h1>{t('welcome.title')}</h1>
      <p className="gate-text">{t('welcome.text')}</p>
      <ProfileForm
        guess
        initial={{ displayName: profile.display_name }}
        submitLabel={t('welcome.go')}
        onSubmit={onSubmit}
      />
    </GateLayout>
  );
}

// Signed in, but loading the membership or profile failed (e.g. no connection).
// `message` null: still loading (shown blank for a moment).
export function LoadError({ message, onSignOut }) {
  const t = useT();
  if (!message) return null;
  return (
    <GateLayout>
      <h1>{APP_NAME}</h1>
      <p className="gate-text" role="alert">{t('books.loadError', { message })}</p>
      <Button variant="link" onClick={onSignOut}>{t('auth.signOut')}</Button>
    </GateLayout>
  );
}
