import BookCard, { BookCardSkeleton } from './BookCard.jsx';

export default function BookGrid({ books, loading, onOpen }) {
  if (loading) {
    return (
      <ul className="grid" aria-label="Loading books" aria-busy="true">
        {Array.from({ length: 10 }, (_, i) => <BookCardSkeleton key={i} />)}
      </ul>
    );
  }
  if (!books.length) return <p className="empty">No books yet.</p>;
  return (
    <ul className="grid" aria-label="Books">
      {books.map((book, i) => (
        <BookCard key={book.id} book={book} eager={i < 10} onOpen={onOpen} />
      ))}
    </ul>
  );
}
