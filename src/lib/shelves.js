// Shelf titles exist in both languages, because Greek needs the genitive
// ("Η βιβλιοθήκη της Μαρίας"), which can't be generated from a name.

export function shelfTitle(profile, lang) {
  if (!profile) return '';
  return (lang === 'el' ? profile.shelf_title_el : profile.shelf_title_en)
    || profile.shelf_title_en || profile.shelf_title_el || profile.display_name;
}

// "From Chrisanthi's bookshelf" / "Από τη βιβλιοθήκη της Χρυσάνθης".
// In Greek the title follows "Από", so its leading article goes from nominative to
// accusative: "Η βιβλιοθήκη…" -> "τη βιβλιοθήκη…", "Το ράφι…" -> "το ράφι…".
export function fromShelfName(profile, lang) {
  const title = shelfTitle(profile, lang);
  if (lang !== 'el') return title;
  return title
    .replace(/^Η\s/, 'τη ')
    .replace(/^Ο\s/, 'τον ')
    .replace(/^Το\s/, 'το ')
    .replace(/^Οι\s/, 'τις ')
    .replace(/^Τα\s/, 'τα ');
}
