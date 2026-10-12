import { HugeiconsIcon } from '@hugeicons/react';
import { UserIcon } from '@hugeicons/core-free-icons';
import Cover from './Cover.jsx';
import { useT } from '../i18n/index.jsx';
import { categoryLabel } from '../i18n/categories.js';

// owner: the friend's name, shown on the Friends tab (all friends' books in one grid).
export default function BookCard({ book, eager, onOpen, highlight, owner }) {
  const t = useT();
  return (
    <li className={highlight ? 'card is-new' : 'card'} data-book-id={book.id} onClick={(e) => onOpen(book.id, e.currentTarget.querySelector('.open'))}>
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
      {owner && (
        <p className="owner">
          <HugeiconsIcon icon={UserIcon} size={14} strokeWidth={1.6} aria-hidden="true" />
          <span><span className="visually-hidden">{t('friends.ownerLabel')} </span>{owner}</span>
        </p>
      )}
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
