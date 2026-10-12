import { useCallback, useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n/index.jsx';
import { APP_NAME_AFTER_SE } from '../config.js';
import Button from '../components/Button.jsx';
import { Checkbox } from '../components/Field.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import { myInvite, listMembers, removeMember, inviteUrl } from '../lib/invites.js';

// remove-member error codes with their own message (members.errors.*)
const REMOVE_ERRORS = ['not_signed_in', 'not_allowed', 'cannot_remove_self', 'not_a_member'];

// "/invites" (every member): your invite link, always the same, to copy or share with as many
// friends as you like. Admins also see the members, with removing someone (the database checks
// admin itself).
export default function InvitesPage({ me, onToast, onMembersChanged }) {
  const { t, lang } = useI18n();
  const [token, setToken] = useState(null);
  const [members, setMembers] = useState(null);
  const [error, setError] = useState(null);
  const errorRef = useRef(null);
  // An error from a button further down (e.g. Remove) still shows where it can be seen.
  useEffect(() => { if (error) errorRef.current?.scrollIntoView({ block: 'nearest' }); }, [error]);
  const [removing, setRemoving] = useState(null);    // member being confirmed
  const [deleteBooks, setDeleteBooks] = useState(false);
  const [busy, setBusy] = useState(false);

  const loadMembers = useCallback(async () => {
    if (!me.is_admin) return;
    try { setMembers(await listMembers()); } catch (e) { setError(t('invites.error', { message: e.message || String(e) })); }
  }, [me.is_admin, t]);

  useEffect(() => {
    let cancelled = false;
    myInvite().then(
      (tk) => { if (!cancelled) setToken(tk); },
      (e) => { if (!cancelled) setError(t('invites.error', { message: e.message || String(e) })); },
    );
    loadMembers();
    return () => { cancelled = true; };
  }, [loadMembers, t]);

  const date = (iso) => new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso));

  const confirmRemove = async () => {
    setBusy(true);
    try {
      await removeMember(removing.user_id, deleteBooks);
      onToast(deleteBooks ? t('members.removedWithBooks') : t('members.removed'));
      setRemoving(null);
      await loadMembers();
      onMembersChanged();
    } catch (err) {
      setRemoving(null);
      const code = err.message;
      if (code === 'photos_not_deleted' || code === 'books_not_deleted') {
        // Removed, but some books/photos are left (hidden from everyone).
        setError(t('members.errors.partial'));
        await loadMembers();
        onMembersChanged();
      } else if (REMOVE_ERRORS.includes(code)) setError(t(`members.errors.${code}`));
      else setError(t('invites.error', { message: code || String(err) }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="wrap page page-narrow invites-page">
      <div className="page-head">
        <h1>{t('invites.title')}</h1>
        <p className="subtitle">{t('invites.intro')}</p>
      </div>

      <section className="invite-fresh" aria-busy={!token && !error}>
        {token ? (
          <>
            <p className="invite-fresh-title">{t('invites.ready')}</p>
            <p className="invite-link">{inviteUrl(token)}</p>
            <ShareButtons token={token} />
          </>
        ) : !error && (
          <p className="invite-fresh-title">{t('invites.preparing')}</p>
        )}
      </section>
      {error && <p ref={errorRef} className="flow-error" role="alert">{error}</p>}

      {me.is_admin && (
        <section className="invites-section">
          <h2 className="shelf-heading">{t('members.title')}</h2>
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
        </section>
      )}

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
    </main>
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
