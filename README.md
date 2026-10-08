# My Bookshelf · Η βιβλιοθήκη μου

A small static site showing every book I've read, styled like a bookshop catalogue.
No build step and no framework: just `index.html`, `styles.css`, `app.js`, `books.json` and the `covers/` folder.

## How to add a book

1. **Add the covers** to `covers/`:
   - `covers/<id>-gr.jpg`: the Greek edition
   - `covers/<id>-en.jpg`: the English edition (skip this if there isn't one)

   `<id>` is a short, unique, lowercase name with dashes, e.g. `little-women`.
   Portrait images about 2:3 work best (e.g. 400×600 or larger).

2. **Add one entry to `books.json`**. Copy an existing entry, paste it at the end of the list (mind the comma between entries), and edit it:

```json
{
  "id": "little-women",
  "title_gr": "Μικρές κυρίες",
  "title_en": "Little Women",
  "author": "Louisa May Alcott",
  "author_gr": "Λουίζα Μέι Άλκοτ",
  "season": "autumn", "year": 2026,
  "categories": ["Classics", "Coming-of-Age"],
  "description": "One or two sentences about the book.",
  "english_edition": true,
  "cover_gr": "covers/little-women-gr.jpg",
  "cover_en": "covers/little-women-en.jpg"
}
```

| Field | Notes |
|---|---|
| `season` | `"spring"`, `"summer"`, `"autumn"`, `"winter"`, or `null` if you only remember the year |
| `season_label` | Optional. Shown instead of the season, e.g. `"Winter 2026–27"` for a winter that spans two years. It counts at the end of `year` when sorting |
| `categories` | Any number, shown as small tags on the card |
| `english_edition` | `false` if the book was never published in English. Then set `title_en` and `cover_en` to `null`, and the card shows "Greek edition only" |
| `cover_gr` / `cover_en` | Paths to the images. If a file is missing or broken, the site draws a coloured placeholder with the title and author |
| `isbn_gr`, `notes` | Optional, for your own reference (not shown on the site) |

3. Upload the changed files. That's it: the book count updates by itself.

> Tip: paste `books.json` into <https://jsonlint.com> if the page shows "Could not load books.json". A missing comma is the usual cause.

## Previewing locally

Browsers won't load `books.json` when you open `index.html` straight from disk. Start a tiny local server in this folder instead:

```bash
npx serve .
```

Or, with Python: `python -m http.server 8000`, then open <http://localhost:8000>.

## Hosting for free

- **Netlify**: drag the whole folder onto <https://app.netlify.com/drop>.
- **GitHub Pages**: push the folder to a repository, then go to *Settings → Pages* and deploy from the `main` branch root.

## Features

- Responsive grid: 2 columns on phones, 3–4 on tablets, 5–6 on desktop
- Greek cover on each card; on desktop, hovering slides it aside to reveal the English cover behind it
- The detail view shows both covers and when I read the book (e.g. "🍂 Read in Autumn 2023")
- Detail view: a bottom sheet on mobile (swipe down to close) and a centred modal on desktop. It closes with ✕, Esc, or a click outside
- Books are listed most recently read first
- Deep links: `…/#the-island` opens that book directly
