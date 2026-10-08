import Cover from './Cover.jsx';
import { useT } from '../i18n/index.jsx';
import { categoryLabel } from '../i18n/categories.js';

export default function BookCard({ book, eager, onOpen }) {
  const t = useT();
  return (
    <li className="card" onClick={(e) => onOpen(book.id, e.currentTarget.querySelector('.open'))}>
      <div className="media">
        <div className="cover">
          <Cover src={book.coverUrl} alt={t('detail.coverOf', { title: book.title })} title={book.title} author={book.author} eager={eager} />
        </div>
      </div>
      <h3 className="t-title" lang={book.language || undefined}>
        <button type="button" className="open" aria-haspopup="dialog">{book.title}</button>
      </h3>
      {book.author && <p className="meta">{book.author}</p>}
      {book.categories.length > 0 && <p className="cats">{book.categories.map((c) => categoryLabel(t, c)).join(' · ')}</p>}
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
