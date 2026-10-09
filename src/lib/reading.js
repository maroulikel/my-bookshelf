// When a book was READ (not published): season + year, e.g. "🍂 Read in Autumn 2023".
// Both are optional: a season alone, a year alone, or nothing at all.

export const SEASON_EMOJI = { spring: '🌸', summer: '☀️', autumn: '🍂', winter: '❄️' };

// Order within a year. A winter that spans two years (has a season label like "Winter 2024–25")
// counts at the end of its first year; an unknown season sorts first.
const SEASON_ORDER = { winter: 0, spring: 1, summer: 2, autumn: 3 };

// "🍂 Read in Autumn 2023" / "🍂 Το διάβασα το Φθινόπωρο του 2023", or null when unknown.
// A winter spanning two years shows as "2024–25" (built from read_year, so it translates too).
export function readText(book, t) {
  const season = SEASON_EMOJI[book.read_season] ? book.read_season : null;
  const year = book.read_year || null;
  if (!season && !year) return null;
  if (!season) return t('read.inYear', { year });
  const vars = { emoji: SEASON_EMOJI[season], season: t(`seasons.${season}`) };
  if (!year) return t('read.inSeasonOnly', vars);
  const spans = season === 'winter' && book.read_season_label;
  return t('read.inSeason', { ...vars, year: spans ? `${year}–${String(year + 1).slice(-2)}` : year });
}

function readKey(book) {
  let order = -1;
  if (book.read_season) {
    order = book.read_season === 'winter' && book.read_season_label ? 4 : SEASON_ORDER[book.read_season];
  }
  return (book.read_year || 0) * 10 + order; // no year: after all dated books
}

// Most recently read first; ties keep the order the books were added (later first).
export function sortByMostRecentlyRead(books) {
  return [...books].sort((a, b) => readKey(b) - readKey(a) || (b.sortIndex ?? 0) - (a.sortIndex ?? 0));
}
