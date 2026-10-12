import { useCallback, useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n/index.jsx';
import { APP_NAME_AFTER_SE } from '../config.js';
import Button from '../components/Button.jsx';
import Field, { Checkbox } from '../components/Field.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import {
  createInvite, revokeInvite, listInvites, listMembers, removeMember, inviteUrl,
} from '../lib/invites.js';

const DAY = 24 * 60 * 60 * 1000;
// remove-member error codes with their own message (members.errors.*)
const REMOVE_ERRORS = ['not_signed_in', 'not_allowed', 'cannot_remove_self', 'not_a_member'];

// "/invites" (admins only; the database refuses everyone else too): make an invite link and send
// it, see your invites and their status, and the list of members (with removing someone).
export default function InvitesPage({ me, profiles, onToast, onMembersChanged }) {
  const { t, lang } = useI18n();
  const [note, setNote] = useState('');
  const [creating, setCreating] = useState(false);
  const [fresh, setFresh] = useState(null);          // the invite just made: { token, note }
  const [invites, setInvites] = useState(null);
  const [members, setMembers] = useState(null);
  const [error, setError] = useState(null);
  const errorRef = useRef(null);
  // An error from a button further down (e.g. Remove) still shows where it can be seen.
  useEffect(() => { if (error) errorRef.current?.scrollIntoView({ block: 'nearest' }); }, [error]);
  const [revoking, setRevoking] = useState(null);    // token being confirmed
  const [removing, setRemoving] = useState(null);    // member being confirmed
  const [deleteBooks, setDeleteBooks] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [inv, mem] = await Promise.all([listInvites(), listMembers()]);
      setInvites(inv);
      setMembers(mem);
    } catch (e) {
      setError(t('invites.error', { message: e.message || String(e) }));
    }
  }, [t]);
  useEffect(() => { load(); }, [load]);

  const date = (iso) => new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso));
  const nameOf = (id) => profiles?.find((p) => p.id === id)?.display_name || members?.find((m) => m.user_id === id)?.display_name;

  const create = async (e) => {
    e.preventDefault();
    if (creating) return;
    setCreating(true);
    setError(null);
    try {
      const inv = await createInvite(note.trim());
      setFresh({ token: inv.token, note: note.trim() });
      setNote('');
      await load();
    } catch (err) {
      setError(err.message === 'too_many_pending' ? t('invites.tooMany') : t('invites.error', { message: err.message || String(err) }));
    } finally {
      setCreating(false);
    }
  };

  const confirmRevoke = async () => {
    setBusy(true);
    try {
      await revokeInvite(revoking);
      if (fresh?.token === revoking) setFresh(null);
      setRevoking(null);
      onToast(t('invites.revoked'));
      await load();
    } catch (err) {
      setRevoking(null);
      setError(t('invites.error', { message: err.message || String(err) }));
    } finally {
      setBusy(false);
    }
  };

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

  const status = (inv) => {
    if (inv.status === 'used') {
      const name = nameOf(inv.used_by);
      return name ? t('invites.status.used', { name }) : t('invites.status.usedUnknown');
    }
    if (inv.status !== 'pending') return t(`invites.status.${inv.status}`);
    const left = Date.parse(inv.expires_at) - Date.now();
    return left < DAY ? t('invites.status.pendingToday') : t('invites.status.pending', { count: Math.ceil(left / DAY) });
  };

  return (
    <main className="wrap page page-narrow invites-page">
      <div className="page-head">
        <h1>{t('invites.title')}</h1>
        <p className="subtitle">{t('invites.intro')}</p>
      </div>

      <form className="invite-new" onSubmit={create}>
        <Field label={t('invites.noteLabel')} hint={t('invites.noteHint')} value={note} onChange={(e) => setNote(e.target.value)} maxLength={80} autoComplete="off" />
        <Button type="submit" variant="primary" aria-busy={creating}>{creating ? t('invites.creating') : t('invites.create')}</Button>
      </form>
      {error && <p ref={errorRef} className="flow-error" role="alert">{error}</p>}

      {fresh && (
        <section className="invite-fresh" aria-live="polite">
          <p className="invite-fresh-title">{fresh.note ? t('invites.readyFor', { name: fresh.note }) : t('invites.ready')}</p>
          <p className="invite-link">{inviteUrl(fresh.token)}</p>
          <ShareButtons token={fresh.token} />
        </section>
      )}

      <section className="invites-section">
        <h2 className="shelf-heading">{t('invites.listTitle')}</h2>
        {invites && !invites.length && <p className="flow-note">{t('invites.empty')}</p>}
        <ul className="row-list">
          {(invites || []).map((inv) => (
            <li key={inv.token} className={`row-item is-${inv.status}`}>
              <div className="row-main">
                <p className="row-title">{inv.note || t('invites.noNote')}</p>
                <p className="row-meta">{t('invites.created', { date: date(inv.created_at) })}</p>
                <p className={`row-status is-${inv.status}`}>{status(inv)}</p>
              </div>
              {inv.status === 'pending' && (
                <div className="row-actions">
                  <ShareButtons token={inv.token} compact />
                  <Button variant="link" onClick={() => setRevoking(inv.token)}>{t('invites.revoke')}</Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>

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

      <ConfirmDialog
        open={!!revoking}
        title={t('invites.revokeTitle')}
        message={t('invites.revokeText')}
        confirmLabel={t('invites.revoke')}
        cancelLabel={t('invites.keep')}
        danger
        busy={busy}
        onConfirm={confirmRevoke}
        onCancel={() => setRevoking(null)}
      />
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
function ShareButtons({ token, compact = false }) {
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
    <div className={`share-buttons${compact ? ' is-compact' : ''}`}>
      <Button onClick={() => copy(link)}>{done === 'copied' ? t('invites.copied') : t('invites.copy')}</Button>
      <Button variant={compact ? 'pill' : 'primary'} onClick={share}>{t('invites.share')}</Button>
    </div>
  );
}
