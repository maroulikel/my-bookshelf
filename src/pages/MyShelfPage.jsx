import { useEffect, useState } from 'react';
import { Add01Icon } from '@hugeicons/core-free-icons';
import Button from '../components/Button.jsx';
import { useI18n } from '../i18n/index.jsx';
import { shelfTitle } from '../lib/shelves.js';
import { TABPANEL_ID } from '../components/Tabs.jsx';
import BookGrid from '../components/BookGrid.jsx';
import EmptyState from '../components/EmptyState.jsx';

// "/" — only my own books, with my shelf title, the book count and "+ Add a book".
export default function MyShelfPage({ me, books, error, onOpen, onAdd, highlightId }) {
  const { t, lang } = useI18n();
  const empty = books && books.length === 0 && !error;

  // Has the page been scrolled? (The floating button then hides its label.)
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    addEventListener('scroll', onScroll, { passive: true });
    return () => removeEventListener('scroll', onScroll);
  }, []);
  return (
    <main className="wrap page" id={TABPANEL_ID} role="tabpanel" aria-labelledby="tab-mine" tabIndex={-1}>
      <div className="page-head page-head-row">
        <div>
          <h1 className="shelf-title">{shelfTitle(me, lang)}</h1>
          <p className="subtitle">
            {books ? t('books.count', { count: books.length }) : <span className="skel-text" aria-label={t('books.loading')} />}
          </p>
        </div>
        {!empty && <Button className="btn-add" onClick={onAdd}>{t('shelf.addBook')}</Button>}
      </div>
      {error ? <p className="empty" role="alert">{t('books.loadError', { message: error })}</p>
        : empty ? (
          <EmptyState
            scene="shelf"
            title={t('shelf.emptyTitle')}
            text={t('shelf.empty')}
            action={<Button variant="primary" onClick={onAdd}>{t('shelf.addBook')}</Button>}
          />
        ) : <BookGrid books={books || []} loading={!books} onOpen={onOpen} highlightId={highlightId} />}
      {/* Phones: a floating "+ Add a book" at the bottom right, above the safe area. Once the
          page is scrolled it shrinks smoothly to a round "+"; back at the top it opens again. */}
      {!empty && (
        <Button
          variant="fab"
          className={scrolled ? undefined : 'is-extended'}
          icon={Add01Icon} iconSize={26} iconStroke={2.2}
          onClick={onAdd}
          aria-label={t('shelf.addBookFab')}
        >
          <span className="fab-label" aria-hidden="true">{t('shelf.addBookFab')}</span>
        </Button>
      )}
    </main>
  );
}
