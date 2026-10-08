// When a book was READ (not published): season + year, e.g. "🍂 Read in Autumn 2023".

export const SEASON_EMOJI = { spring: '🌸', summer: '☀️', autumn: '🍂', winter: '❄️' };

// Order within a year. A winter that spans two years (has a season label like "Winter 2024–25")
// counts at the end of its first year; an unknown season sorts first.
const SEASON_ORDER = { winter: 0, spring: 1, summer: 2, autumn: 3 };

// "🍂 Read in Autumn 2023" / "🍂 Το διάβασα το Φθινόπωρο του 2023".
// A winter spanning two years shows as "2024–25" (built from read_year, so it translates too).
export function readText(book, t) {
  const season = book.read_season;
  if (!SEASON_EMOJI[season]) return t('read.inYear', { year: book.read_year });
  const spans = season === 'winter' && book.read_season_label;
  const year = spans ? `${book.read_year}–${String(book.read_year + 1).slice(-2)}` : book.read_year;
  return t('read.inSeason', { emoji: SEASON_EMOJI[season], season: t(`seasons.${season}`), year });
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
