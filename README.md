# My Bookshelf · Η βιβλιοθήκη μου

A small, invite-only app where friends each have their own bookshelf. Built with React + Vite; books, accounts and cover images live in Supabase. See [docs/PLAN.md](docs/PLAN.md) for the full plan and phases.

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

## How access works

- Anyone can press "Continue with Google", but only accounts in the `members` table can see bookshelves. Everyone else gets the "invite only" page.
- This is enforced by Row Level Security in the database, not just hidden in the app: without membership, the database returns no books, profiles or cover images.
- Covers are in a private Storage bucket and shown through signed URLs that expire.

## Legacy files

`legacy/books.json` and `legacy/covers/` are the old static site's data, kept as a backup and used once by `npm run import:legacy`. The app no longer reads them. The six covers listed in `CLAUDE.md` are photos of Maria's own books; never overwrite them.
