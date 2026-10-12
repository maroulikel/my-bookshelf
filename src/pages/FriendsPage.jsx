import { useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useI18n } from '../i18n/index.jsx';
import { categoryLabel } from '../i18n/categories.js';
import { shelfTitle } from '../lib/shelves.js';
import { sortByMostRecentlyRead } from '../lib/reading.js';
import { TABPANEL_ID } from '../components/Tabs.jsx';
import BookGrid from '../components/BookGrid.jsx';
import Button from '../components/Button.jsx';

// "/friends" — every other member's books (never mine), filtered by friend and category.
// Filters live in the URL (?friend=<id>&category=<key>) so a view can be shared or bookmarked.
export default function FriendsPage({ me, profiles, books, error, onOpen }) {
  const { t, lang } = useI18n();
  const [params, setParams] = useSearchParams();
  const collator = useMemo(() => new Intl.Collator(lang, { sensitivity: 'base' }), [lang]);

  const friends = useMemo(
    () => profiles.filter((p) => p.id !== me.id).sort((a, b) => collator.compare(a.display_name, b.display_name)),
    [profiles, me.id, collator],
  );
  const countByOwner = useMemo(() => {
    const counts = new Map();
    for (const b of books || []) counts.set(b.owner_id, (counts.get(b.owner_id) || 0) + 1);
    return counts;
  }, [books]);

  // Selected friend: only if it's really one of the friends.
  const friendParam = params.get('friend') || '';
  const friendId = friends.some((f) => f.id === friendParam) ? friendParam : '';
  const shown = useMemo(
    () => (books || []).filter((b) => b.owner_id !== me.id && (!friendId || b.owner_id === friendId)),
    [books, me.id, friendId],
  );

  // Category options: only those present in the books currently shown, A–Z in the current language.
  const categoryOptions = useMemo(() => {
    const counts = new Map();
    for (const b of shown) for (const c of b.categories) counts.set(c, (counts.get(c) || 0) + 1);
    return [...counts].map(([key, count]) => ({ key, count, label: categoryLabel(t, key) }))
      .sort((a, b) => collator.compare(a.label, b.label));
  }, [shown, t, collator]);

  const categoryParam = params.get('category') || '';
  const category = categoryOptions.some((o) => o.key === categoryParam) ? categoryParam : '';

  // Tidy the URL once data is in, if it names a friend or category that doesn't apply.
  useEffect(() => {
    if (!books) return;
    if (friendParam !== friendId || categoryParam !== category) {
      const next = new URLSearchParams(params);
      if (!friendId) next.delete('friend');
      if (!category) next.delete('category');
      setParams(next, { replace: true });
    }
  }, [books, friendParam, friendId, categoryParam, category, params, setParams]);

  const setFilter = (key, value) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value); else next.delete(key);
    if (key === 'friend' && next.get('category')) {
      // Changing friend: keep the category only if that friend has books in it.
      const stillThere = (books || []).some((b) => b.owner_id !== me.id && (!value || b.owner_id === value)
        && b.categories.includes(next.get('category')));
      if (!stillThere) next.delete('category');
    }
    setParams(next);
  };
  const clearFilters = () => setParams(new URLSearchParams());

  const filtered = category ? shown.filter((b) => b.categories.includes(category)) : shown;
  const groups = (friendId ? friends.filter((f) => f.id === friendId) : friends)
    .map((f) => ({ friend: f, books: sortByMostRecentlyRead(filtered.filter((b) => b.owner_id === f.id)) }))
    .filter((g) => friendId || g.books.length > 0);

  let content;
  if (error) content = <p className="empty" role="alert">{t('books.loadError', { message: error })}</p>;
  else if (!books) content = <BookGrid books={[]} loading onOpen={onOpen} />;
  else if (!friends.length) content = <p className="empty-state">{t('friends.noFriends')}</p>;
  else if (!filtered.length) {
    content = (
      <div className="empty-state">
        <p>{t('friends.noMatches')}</p>
        <Button onClick={clearFilters}>{t('friends.clearFilters')}</Button>
      </div>
    );
  } else {
    content = groups.map((g, i) => (
      <section key={g.friend.id} className="shelf-group" aria-labelledby={`shelf-${g.friend.id}`}>
        <h2 className="shelf-heading" id={`shelf-${g.friend.id}`}>
          {t('friends.shelfHeading', { shelf: shelfTitle(g.friend, lang), count: t('books.count', { count: g.books.length }) })}
        </h2>
        <BookGrid books={g.books} onOpen={onOpen} eagerCount={i === 0 ? 10 : 0} />
      </section>
    ));
  }

  return (
    <main className="wrap page" id={TABPANEL_ID} role="tabpanel" aria-labelledby="tab-friends" tabIndex={-1}>
      <h1 className="visually-hidden">{t('tabs.friends')}</h1>
      {friends.length > 0 && (
        <div className="filters">
          <label className="select-pill">
            <span className="visually-hidden">{t('friends.friendLabel')}</span>
            <select value={friendId} onChange={(e) => setFilter('friend', e.target.value)} disabled={!books}>
              <option value="">{t('friends.allFriends')}</option>
              {friends.map((f) => (
                <option key={f.id} value={f.id}>{t('friends.option', { name: f.display_name, count: countByOwner.get(f.id) || 0 })}</option>
              ))}
            </select>
          </label>
          <label className="select-pill">
            <span className="visually-hidden">{t('friends.categoryLabel')}</span>
            <select value={category} onChange={(e) => setFilter('category', e.target.value)} disabled={!books}>
              <option value="">{t('friends.allCategories')}</option>
              {categoryOptions.map((o) => (
                <option key={o.key} value={o.key}>{t('friends.option', { name: o.label, count: o.count })}</option>
              ))}
            </select>
          </label>
        </div>
      )}
      {content}
    </main>
  );
}
