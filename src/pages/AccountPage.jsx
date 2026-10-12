import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft01Icon } from '@hugeicons/core-free-icons';
import { useI18n } from '../i18n/index.jsx';
import { APP_NAME_AFTER_SE } from '../config.js';
import Button from '../components/Button.jsx';
import { Checkbox } from '../components/Field.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import ProfileForm from '../components/ProfileForm.jsx';
import { myInvite, listMembers, removeMember, inviteUrl, deleteAccount } from '../lib/invites.js';

// remove-member error codes with their own message (members.errors.*)
const REMOVE_ERRORS = ['not_signed_in', 'not_allowed', 'cannot_remove_self', 'not_a_member'];

// "/account" (the avatar): no page title, just sections. My account (name, pronouns, email),
// Invite a friend (your one link), Members (admins only), then Sign out and Delete account.
export default function AccountPage({ me, email, onSave, onToast, onMembersChanged, onSignOut, onDeleted }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();
  // Back to where they came from in the app, or to their shelf if they opened this page directly.
  const back = () => (location.key !== 'default' ? navigate(-1) : navigate('/'));
  const [deleting, setDeleting] = useState(false);   // confirm dialog open
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const confirmDelete = async () => {
    setBusy(true);
    try {
      await deleteAccount();
      onDeleted();
    } catch (err) {
      setDeleting(false);
      setBusy(false);
      const code = err.message;
      setError(code === 'last_admin' || code === 'not_signed_in' ? t(`account.errors.${code}`) : t('account.errors.other', { message: code }));
    }
  };

  return (
    <main className="wrap page page-narrow account-page">
      <h1 className="visually-hidden">{t('account.title')}</h1>
      <div className="account-back">
        <Button variant="back" icon={ArrowLeft01Icon} iconSize={20} iconStroke={1.8} onClick={back}>{t('account.back')}</Button>
      </div>

      <section className="account-section" aria-labelledby="account-mine">
        <h2 id="account-mine" className="shelf-heading">{t('account.mine')}</h2>
        <ProfileForm
          key={me.id}
          initialName={me.display_name || ''}
          initialPronouns={me.pronouns}
          email={email}
          submitLabel={t('profile.save')}
          onSubmit={onSave}
        />
      </section>

      <InviteSection />

      {me.is_admin && <MembersSection me={me} onToast={onToast} onMembersChanged={onMembersChanged} />}

      <section className="account-section account-end" aria-label={t('account.end')}>
        {error && <p className="flow-error" role="alert">{error}</p>}
        <div className="account-end-actions">
          <Button onClick={onSignOut}>{t('auth.signOut')}</Button>
          <Button variant="danger-quiet" onClick={() => { setError(null); setDeleting(true); }}>{t('account.delete')}</Button>
        </div>
      </section>

      <ConfirmDialog
        open={deleting}
        title={t('account.deleteTitle')}
        message={t('account.deleteText')}
        confirmLabel={busy ? t('account.deleting') : t('account.delete')}
        cancelLabel={t('invites.keep')}
        danger
        busy={busy}
        onConfirm={confirmDelete}
        onCancel={() => setDeleting(false)}
      />
    </main>
  );
}

// Your invite link, always the same, to copy or share with as many friends as you like.
function InviteSection() {
  const { t } = useI18n();
  const [token, setToken] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    myInvite().then(
      (tk) => { if (!cancelled) setToken(tk); },
      (e) => { if (!cancelled) setError(t('invites.error', { message: e.message || String(e) })); },
    );
    return () => { cancelled = true; };
  }, [t]);

  return (
    <section className="account-section" aria-labelledby="account-invite">
      <h2 id="account-invite" className="shelf-heading">{t('invites.title')}</h2>
      <p className="account-intro">{t('invites.intro')}</p>
      <div className="invite-fresh" aria-busy={!token && !error}>
        {token ? (
          <>
            <p className="invite-link" title={inviteUrl(token)}>{inviteUrl(token)}</p>
            <ShareButtons token={token} />
          </>
        ) : !error && (
          <p className="invite-link">{t('invites.preparing')}</p>
        )}
      </div>
      {error && <p className="flow-error" role="alert">{error}</p>}
    </section>
  );
}

// Copy link, and Share (the phone's share sheet: Viber, WhatsApp, Messenger…). Without a share
// sheet (most computers) Share copies the message instead. The label says what happened for a
// moment, in place.
function ShareButtons({ token }) {
  const { t } = useI18n();
  const [done, setDone] = useState(null); // 'copied' | null
  const link = inviteUrl(token);
  const message = t('invites.shareText', { in: APP_NAME_AFTER_SE, link });

  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => setDone(null), 1500);
    return () => clearTimeout(timer);
  }, [done]);

  const copy = async (text) => {
    try { await navigator.clipboard.writeText(text); setDone('copied'); } catch { /* clipboard blocked */ }
  };
  const share = async () => {
    if (navigator.share) {
      try { await navigator.share({ text: message }); return; } catch (e) { if (e?.name === 'AbortError') return; }
    }
    copy(message);
  };

  return (
    <div className="share-buttons">
      <Button onClick={() => copy(link)}>{done === 'copied' ? t('invites.copied') : t('invites.copy')}</Button>
      <Button variant="primary" onClick={share}>{t('invites.share')}</Button>
    </div>
  );
}

// Admins: everyone in the circle, with removing someone (the database checks admin itself).
function MembersSection({ me, onToast, onMembersChanged }) {
  const { t, lang } = useI18n();
  const [members, setMembers] = useState(null);
  const [error, setError] = useState(null);
  const errorRef = useRef(null);
  useEffect(() => { if (error) errorRef.current?.scrollIntoView({ block: 'nearest' }); }, [error]);
  const [removing, setRemoving] = useState(null);    // member being confirmed
  const [deleteBooks, setDeleteBooks] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { setMembers(await listMembers()); } catch (e) { setError(t('invites.error', { message: e.message || String(e) })); }
  }, [t]);
  useEffect(() => { load(); }, [load]);

  const date = (iso) => new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso));

  const confirmRemove = async () => {
    setBusy(true);
    try {
      await removeMember(removing.user_id, deleteBooks);
      onToast(deleteBooks ? t('members.removedWithBooks') : t('members.removed'));
      setRemoving(null);
      await load();
      onMembersChanged();
    } catch (err) {
      setRemoving(null);
      const code = err.message;
      if (code === 'photos_not_deleted' || code === 'books_not_deleted') {
        // Removed, but some books/photos are left (hidden from everyone).
        setError(t('members.errors.partial'));
        await load();
        onMembersChanged();
      } else if (REMOVE_ERRORS.includes(code)) setError(t(`members.errors.${code}`));
      else setError(t('invites.error', { message: code || String(err) }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="account-section" aria-labelledby="account-members">
      <h2 id="account-members" className="shelf-heading">{t('members.title')}</h2>
      {error && <p ref={errorRef} className="flow-error" role="alert">{error}</p>}
      <ul className="row-list">
        {(members || []).map((m) => (
          <li key={m.user_id} className="row-item">
            <div className="row-main">
              <p className="row-title">
                {m.display_name || m.email}
                {m.user_id === me.id && <span className="row-you"> ({t('members.you')})</span>}
              </p>
              <p className="row-meta">{m.email}</p>
              <p className="row-meta">{t('members.joined', { date: date(m.joined_at) })} · {t('books.count', { count: Number(m.books) })}</p>
            </div>
            {m.user_id !== me.id && (
              <div className="row-actions">
                <Button variant="danger-quiet" onClick={() => { setDeleteBooks(false); setRemoving(m); }}>{t('members.remove')}</Button>
              </div>
            )}
          </li>
        ))}
      </ul>

      <ConfirmDialog
        open={!!removing}
        title={removing ? t('members.removeTitle', { name: removing.display_name || removing.email }) : ''}
        message={t('members.removeText')}
        confirmLabel={busy ? t('members.removing') : t('members.remove')}
        cancelLabel={t('invites.keep')}
        danger
        busy={busy}
        onConfirm={confirmRemove}
        onCancel={() => setRemoving(null)}
      >
        <Checkbox label={t('members.deleteBooks')} checked={deleteBooks} onChange={(e) => setDeleteBooks(e.target.checked)} />
      </ConfirmDialog>
    </section>
  );
}
