import { useI18n } from '../i18n/index.jsx';
import { shelfTitle } from '../lib/shelves.js';
import { TABPANEL_ID } from '../components/Tabs.jsx';
import BookGrid from '../components/BookGrid.jsx';

// "/" — only my own books, with my shelf title and the book count.
export default function MyShelfPage({ me, books, error, onOpen }) {
  const { t, lang } = useI18n();
  return (
    <main className="wrap page" id={TABPANEL_ID} role="tabpanel" aria-labelledby="tab-mine" tabIndex={-1}>
      <div className="page-head">
        <h1>{shelfTitle(me, lang)}</h1>
        <p className="subtitle">
          {books ? t('books.count', { count: books.length }) : <span className="skel-text" aria-label={t('books.loading')} />}
        </p>
      </div>
      {error
        ? <p className="empty" role="alert">{t('books.loadError', { message: error })}</p>
        : <BookGrid books={books || []} loading={!books} onOpen={onOpen} />}
    </main>
  );
}
