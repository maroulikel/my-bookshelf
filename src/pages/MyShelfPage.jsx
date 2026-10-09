import { HugeiconsIcon } from '@hugeicons/react';
import { Add01Icon } from '@hugeicons/core-free-icons';
import { useI18n } from '../i18n/index.jsx';
import { shelfTitle } from '../lib/shelves.js';
import { TABPANEL_ID } from '../components/Tabs.jsx';
import BookGrid from '../components/BookGrid.jsx';

// "/" — only my own books, with my shelf title, the book count and "+ Add a book".
export default function MyShelfPage({ me, books, error, onOpen, onAdd, highlightId }) {
  const { t, lang } = useI18n();
  const empty = books && books.length === 0 && !error;
  return (
    <main className="wrap page" id={TABPANEL_ID} role="tabpanel" aria-labelledby="tab-mine" tabIndex={-1}>
      <div className="page-head page-head-row">
        <div>
          <h1>{shelfTitle(me, lang)}</h1>
          <p className="subtitle">
            {books ? t('books.count', { count: books.length }) : <span className="skel-text" aria-label={t('books.loading')} />}
          </p>
        </div>
        {!empty && <button type="button" className="btn-pill btn-add" onClick={onAdd}>{t('shelf.addBook')}</button>}
      </div>
      {error ? <p className="empty" role="alert">{t('books.loadError', { message: error })}</p>
        : empty ? (
          <div className="empty-state">
            <p>{t('shelf.empty')}</p>
            <button type="button" className="btn-pill btn-primary" onClick={onAdd}>{t('shelf.addBook')}</button>
          </div>
        ) : <BookGrid books={books || []} loading={!books} onOpen={onOpen} highlightId={highlightId} />}
      {/* Phones: a round floating "+" at the bottom right, above the safe area. */}
      {!empty && (
        <button type="button" className="fab" onClick={onAdd} aria-label={t('shelf.addBookFab')}>
          <HugeiconsIcon icon={Add01Icon} size={26} strokeWidth={2.2} absoluteStrokeWidth aria-hidden="true" />
        </button>
      )}
    </main>
  );
}
