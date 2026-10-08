// When a book was READ (not published): season + year, e.g. "🍂 Read in Autumn 2023".

export const SEASONS = {
  spring: { emoji: '🌸', label: 'Spring' },
  summer: { emoji: '☀️', label: 'Summer' },
  autumn: { emoji: '🍂', label: 'Autumn' },
  winter: { emoji: '❄️', label: 'Winter' },
};

// Order within a year. A winter that spans two years (has a season label like "Winter 2024–25")
// counts at the end of its first year; an unknown season sorts first.
const SEASON_ORDER = { winter: 0, spring: 1, summer: 2, autumn: 3 };

export function readText(book) {
  const s = SEASONS[book.read_season];
  if (book.read_season_label) return `${s ? s.emoji : '📖'} Read in ${book.read_season_label}`;
  if (!s) return `📖 Read in ${book.read_year}`;
  return `${s.emoji} Read in ${s.label} ${book.read_year}`;
}

function readKey(book) {
  let order = -1;
  if (book.read_season) {
    order = book.read_season === 'winter' && book.read_season_label ? 4 : SEASON_ORDER[book.read_season];
  }
  return (book.read_year || 0) * 10 + order;
}

// Most recently read first; ties keep the order the books were added (later first).
export function sortByMostRecentlyRead(books) {
  return [...books].sort((a, b) => readKey(b) - readKey(a) || (b.sortIndex ?? 0) - (a.sortIndex ?? 0));
}
