# My Bookshelf — plan

## Vision

An invite-only app where each person has their own bookshelf (e.g. "Maria's bookshelf", "Chrisanthi's bookshelf"). Everyone who's a member can see everyone's bookshelves. Each person can add, edit and delete only their own books. Friends can install it on their phone's home screen.

## Decisions

- **Frontend:** React + Vite (JavaScript, or TypeScript if clearly better). No Next.js, no heavy UI library. Plain CSS (or CSS modules) carrying over the current styles. React Router only if we need real URLs per page (e.g. a link to a book).
- **Sign-in:** Google only, via Supabase Auth.
- **Invite only:** anyone can press "Continue with Google", but only people with an invite become members. Non-members see a friendly page saying it's invite-only, and nothing else. Membership is enforced in the database with Row Level Security, not just hidden in the UI.
- **Visibility:** everyone who's a member sees all bookshelves.
- **Data:** Supabase (Postgres + Storage), hosted in the EU (Ireland, eu-west-1). Supabase has no Greek region; Ireland keeps the data under EU rules and the speed difference from Frankfurt is negligible. Covers and back-cover photos are stored in a private bucket and shown via signed URLs or authenticated access, never as public links.
- **AI reading of book photos (Phase 4):** Google Gemini API on its free tier (this is a test project with no budget), called only from a server-side function (Supabase Edge Function). The API key never goes in frontend code or Git. Trade-off accepted: on the free tier Google may use the photos sent to improve its products. Switching to a paid AI later only means changing that one function.
- **Hosting (later):** Vercel, connected to the private GitHub repo. Vercel builds the app automatically.
- **Mobile:** a Progressive Web App (Phase 6), installable via "Add to Home Screen". No App Store / Play Store app.
- **Design:** keep the current look — white minimal style, GFS Didot + Commissioner, covers with 4px corners, drop shadow and spine effect.
- **Card hover:** a simple, smooth lift only — `translateY(-4px)` and a slightly larger shadow (`0 12px 24px rgba(0,0,0,0.22)`), 250ms `cubic-bezier(0.22, 1, 0.36, 1)` in, 150ms out. No slide, no second image on the card.
- **One edition per book:** only the one the person owns and uploads. No second-language editions, no English titles or covers for Greek books (or vice versa). No "Greek edition only" label.
- **Back cover:** its photo is used to read the summary (Phase 4). It can be shown in the book's detail view, but never on the card.
- **Summary:** the back-cover text, in the language of the book.
- **UI language:** Greek / English switch in the header (Phase 2). Book data (titles, summaries) always stays in its own language.
- **Categories:** a fixed list of keys (e.g. `historical-fiction`), stored on books as keys and translated in the app (`src/i18n/el.json` / `en.json` under "categories"). The allowed list is enforced in the database by `public.allowed_categories()` and mirrored in `src/i18n/categories.js`; keep them in sync. Phase 4's AI may only choose from this list. Includes `family-drama` in addition to the original examples.
- **Shelf titles in both languages:** profiles have `shelf_title_el` and `shelf_title_en` (Greek needs the genitive, e.g. "Η βιβλιοθήκη της Μαρίας", which can't be generated). New members fill in both in Phase 5, pre-filled with a sensible guess.
- **Language source:** signed in, the profile's `ui_language` (saved when switching, so it follows the person across devices); signed out, the browser language (Greek if it starts with "el", otherwise English), remembered in localStorage.
- **Routing:** React Router. `/` = my bookshelf, `/friends` = friends' bookshelves, with filters in the URL (`?friend=<id>&category=<key>`). A book opens via `#<book-id>`. Hosting (Vercel) needs a rewrite of all paths to `index.html`.

## Phases

- [x] **Phase 1:** Move the site to React + Vite (same design). Supabase + Google sign-in + invite-only enforcement + database schema + move Maria's 23 books in. The app reads books from Supabase.
- [x] **Phase 2:** Two main tabs, "My bookshelf" and "Friends' bookshelves". The Friends tab has two dropdowns: friend (default "All friends") and category (default "All categories"). Header shows the signed-in person's shelf title, a language switch (ΕΛ / EN, remembered per user in their profile) and sign out. All UI text goes through a small translation file (el + en).
- [x] **Phase 3:** "Add a new book": step 1 front cover photo, step 2 back cover photo. Each step offers "Take photo" (camera) or "Choose from library" (on phones both, via one file input with `accept="image/*"`). Automatic straighten and crop of the cover (detect the 4 corners, perspective-correct, trim the background), with an option to drag the corners by hand. Then ask "When did you read it?" (season + year). Images are resized to about 1200px tall and saved to Storage.
- [x] **Phase 4:** The phone reads the back-cover text itself (tesseract.js); the Edge Function sends both photos and those text lines to the Gemini API, which reads title, author, language, publisher, ISBN (from the barcode number) and says which lines are the back-cover summary (Gemini won't copy published text word for word), plus small word corrections; the summary is put together from those lines in the book's language. It then looks up missing details such as categories via the ISBN (Open Library / Google Books), for this edition only. Step 4 then shows everything that was found as a read-only summary to **approve** in one tap; only if the person doesn't approve does it open the same details as a pre-filled, editable form. The editable form opens straight away only when nothing could be read (e.g. the photos are unreadable or the reading fails). Until Phase 4, Step 4 is the manual form. The summary appears on the book page. Rate-limit per user and handle errors gracefully.
- [ ] **Phase 5:** Invites. Maria (admin) can create invite links from a small "Invite a friend" screen. A link can be used once and expires after 14 days. A new member picks their display name and shelf title (Greek and English, pre-filled with a sensible guess) on first sign-in. Admin can see and revoke invites.
- [ ] **Phase 6:** Installable on phones (PWA). Web app manifest (name "Bookshelf", short name, white theme colour, standalone display), app icons in all needed sizes including an Apple touch icon, a small service worker for caching the app shell (never cache private book data or images across users), safe-area padding for notched phones, and a one-time, dismissible "Add to your home screen" hint with the right steps for iPhone (Share, then Add to Home Screen) and Android (Install app). Check that the camera works when opened from the home screen icon on both iPhone and Android.
