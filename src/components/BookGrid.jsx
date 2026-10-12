import BookCard, { BookCardSkeleton } from './BookCard.jsx';
import { useT } from '../i18n/index.jsx';
import EmptyState from './EmptyState.jsx';

// ownerOf(book): optional, the owner's name to show on each card (Friends tab).
export default function BookGrid({ books, loading, onOpen, eagerCount = 10, highlightId, ownerOf }) {
  const t = useT();
  if (loading) {
    return (
      <ul className="grid" aria-label={t('books.loading')} aria-busy="true">
        {Array.from({ length: 10 }, (_, i) => <BookCardSkeleton key={i} />)}
      </ul>
    );
  }
  if (!books.length) return <EmptyState scene="shelf" text={t('books.empty')} />;
  return (
    <ul className="grid">
      {books.map((book, i) => (
        <BookCard key={book.id} book={book} eager={i < eagerCount} onOpen={onOpen} highlight={book.id === highlightId} owner={ownerOf?.(book)} />
      ))}
    </ul>
  );
}
