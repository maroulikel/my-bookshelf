# My Bookshelf · Η βιβλιοθήκη μου

A small, invite-only app where friends each have their own bookshelf. Built with React + Vite; books, accounts and cover images live in Supabase. See [docs/PLAN.md](docs/PLAN.md) for the full plan and phases.

**Live:** <https://my-bookshelf-bice-ten.vercel.app>

## Install and run

You need [Node.js](https://nodejs.org) (LTS).

```bash
npm install
```

```bash
npm run dev
```

Then open <http://localhost:5173>. Before the first run, create your `.env` (next section), or the app will say it's missing its settings.

## Settings (`.env`)

Copy `.env.example` to `.env` and fill it in from the Supabase dashboard. `.env` is ignored by Git and must never be committed.

- `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` are the only values the website uses. They're public by design: what anyone can do with them is limited by Row Level Security in the database.
- `SUPABASE_SECRET_KEY` and `SUPABASE_DB_URL` are for the local scripts only. They have no `VITE_` prefix, so Vite never puts them in the browser.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Runs the app locally at <http://localhost:5173> |
| `npm run build` | Builds the production version into `dist/` |
| `npm run db:push` | Applies new SQL migrations from `supabase/migrations/` to the database |
| `npm run import:legacy` | One-off: copies the 23 legacy books and their Greek covers into Supabase. Safe to run twice |
| `npm run check:rls` | Checks, against the real database, that non-members can't read anything. Add an email to also check that account: `npm run check:rls -- someone@gmail.com` |
| `npm run seed:test-friends -- --yes` | Dev only: adds two fake members (Test Friend A and B) with a few books, to try out the Friends tab. Without `--yes` it only shows what it would do |
| `npm run remove:test-friends -- --yes` | Deletes those fake members completely (accounts, profiles, books, cover files) |

## Hosting (Vercel)

The app is hosted on Vercel, connected to the GitHub repo:

- Every push to `main` updates the live site.
- Every pull request gets its own preview link, to try the change before merging. Google sign-in works there too.
- Vercel only has the two public `VITE_SUPABASE_...` values. Secret keys never go in Vercel.
- `vercel.json` sends every path to `index.html`, so links like `/friends` work.

## Reading book details from photos

When someone adds a book:

1. The phone reads the back-cover text itself with tesseract.js (Greek, or English when the text is
   mostly Latin letters). Its files are copied from `node_modules` into `public/tesseract/` by
   `scripts/copy-tesseract.mjs` before every `npm run dev` / `npm run build` (git-ignored).
2. The photos and those text lines go to the `read-book` Supabase Edge Function
   (`supabase/functions/read-book/`). It uses Google's Gemini API on its free tier to read the
   title, author, language, publisher and ISBN, pick categories, and say **which lines** are the
   summary, plus small word corrections. Gemini never copies the summary itself: Google refuses to
   repeat published text word for word.
3. The function builds the summary from those lines, and fills any gaps by ISBN from Google
   Books and Open Library.

- The Gemini key is stored only as a Supabase secret, `GEMINI_API_KEY` (Dashboard → Edge
  Functions → Secrets). It's never in the website, `.env` or Git.
- Each person can do 10 readings per 10 minutes and 40 per day (`public.ai_reads`).
- If the free tier is busy, the function tries the next model in its list.
- To upload a new version of the function (after `npx supabase login` once):

```bash
npx supabase functions deploy read-book --project-ref upshodktpnmamczjmbhs --use-api
```

## Languages

The interface is in Greek and English (ΕΛ | EN in the header). All UI text lives in `src/i18n/el.json` and `src/i18n/en.json`; components get it through `useT()`. Book data (titles, authors, summaries) is never translated. Categories are stored as fixed keys (e.g. `historical-fiction`) and translated through the same files; the allowed list is in `src/i18n/categories.js` and enforced by the database.

## How access works

- Anyone can press "Continue with Google", but only accounts in the `members` table can see bookshelves. Everyone else gets the "invite only" page.
- This is enforced by Row Level Security in the database, not just hidden in the app: without membership, the database returns no books, profiles or cover images.
- Covers are in a private Storage bucket and shown through signed URLs that expire.

## Legacy files

`legacy/books.json` and `legacy/covers/` are the old static site's data, kept as a backup and used once by `npm run import:legacy`. The app no longer reads them. The six covers listed in `CLAUDE.md` are photos of Maria's own books; never overwrite them.
