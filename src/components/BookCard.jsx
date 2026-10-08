import Cover from './Cover.jsx';

export default function BookCard({ book, eager, onOpen }) {
  return (
    <li className="card" onClick={(e) => onOpen(book.id, e.currentTarget.querySelector('.open'))}>
      <div className="media">
        <div className="cover">
          <Cover src={book.coverUrl} alt={`Cover of ${book.title}`} title={book.title} author={book.author} eager={eager} />
        </div>
      </div>
      <h2 className="t-title" lang={book.language || undefined}>
        <button type="button" className="open" aria-haspopup="dialog">{book.title}</button>
      </h2>
      {book.author && <p className="meta">{book.author}</p>}
      {book.categories.length > 0 && <p className="cats">{book.categories.join(' · ')}</p>}
    </li>
  );
}

export function BookCardSkeleton() {
  return (
    <li className="card skeleton" aria-hidden="true">
      <div className="media"><div className="cover" /></div>
      <div className="skel-line title" />
      <div className="skel-line short" />
    </li>
  );
}
