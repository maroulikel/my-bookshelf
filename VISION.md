# VISION: Το ραφάκι
<!-- qd-vision-template: v1 -->
North star: an invite-only circle of friends who browse each other's bookshelves and add their own books from a phone photo. Standing constraint: a personal showcase among friends, not a shop; phone first, and the white minimal look (Source Sans 3 + Commissioner, covers drawn as physical books) wins over convenience.
- These tables, then the existing code, are the system. Use the file a Components row names and icons from `icon-package` only; never build a second one.
- Propose, never add: a token, component, variant or dependency missing here is proposed with its name, value and use, and used once approved.
- A token the tokens file holds and the table lacks is proposed, not approved, and so is a DESIGN.md token the table lacks. Where DESIGN.md and this file both name a token, this file wins.
- The one exception is a sync: a value the table already declares and the tokens file lacks is a sync, not a new decision; add it to the tokens file with that value and say so.
- Never edit this file during a build; propose the row diff. Decided entries in FEEDBACK.md bind like this file: read them before you build. Fill or delete each table: a table you keep is filled. Run `node .claude/design-fleet/run.mjs lint` after editing this contract.
- No prices, carts, ratings, search or sorting. The only filters are friend and category on the Friends tab (docs/PLAN.md).
- Titles use Source Sans 3 at regular weight: they stay at 400 with `font-synthesis: none`, never bold.
- Covers look like physical books: 4px corners, `shadow.book`, the spine and sheen overlay. Card hover is the lift only (`translateY(-4px)`, `shadow.bookHover`), mouse and trackpad only.
- UI text is Greek only and goes through `src/i18n`; book data stays in its own language.
<!-- qd:lint-hooks -->
| Hook | Value |
|---|---|
| `tokens-path` | src/styles.css |
| `icon-package` | @hugeicons/core-free-icons |
<!-- qd:tokens -->
| Token | Value | Use |
|---|---|---|
| `color.bg` | #ffffff | Page background |
| `color.surface` | #f7f7f7 | Placeholders, skeletons, hover fills, segmented tabs |
| `color.ink` | #222222 | Body text, primary buttons, active states |
| `color.muted` | #717171 | Secondary text, captions, inactive tabs |
| `color.line` | #ebebeb | Dividers and borders |
| `color.focus` | #222222 | Focus-visible ring |
| `shadow.soft` | 0 6px 16px rgba(0, 0, 0, .12) | Menus, dialogs, toast, button hover |
| `shadow.book` | 4px 8px 16px rgba(0, 0, 0, .2) | Book covers at rest, lit from the left |
| `shadow.bookHover` | 0 12px 24px rgba(0, 0, 0, .22) | Lifted card cover |
| `radius` | 12px | Menus, fields, dropzone, notes |
| `radius.book` | 4px | Book covers |
| `font.sans` | 'Commissioner', system-ui, sans-serif | Body and UI |
| `font.serif` | 'Source Sans 3', system-ui, sans-serif | Headings and titles (the token name is kept; it is now a sans-serif) |
| `ease` | cubic-bezier(0.2, 0.8, 0.2, 1) | Colour, border and background changes |
| `ease.lift` | cubic-bezier(0.22, 1, 0.36, 1) | Card lift, sheet, toast, tab underline |
| `gutter` | 24px | Page side padding on phones; 40px from 744px, 80px from 1128px |
| `appbar-h` | 60px | App bar height on phones; 68px from 744px |
<!-- qd:spacing -->
| Spacing token | Value | Use |
|---|---|---|
| `space.4` | 4px | Title to meta line |
| `space.6` | 6px | Label to field, tight text pairs |
| `space.8` | 8px | Chip gaps, small stacks |
| `space.10` | 10px | Button rows, menu items |
| `space.12` | 12px | Filter gap, cover to title, flow buttons |
| `space.14` | 14px | Chip and field side padding |
| `space.16` | 16px | Header gaps, standard padding |
| `space.20` | 20px | Flow body on phones, section rules |
| `space.24` | 24px | Grid column gap, phone gutter, page top |
| `space.28` | 28px | Page head on phones, tab gap |
| `space.32` | 32px | Filters to grid, page top on desktop |
| `space.40` | 40px | Grid row gap, tablet gutter |
| `space.56` | 56px | Between shelf groups, page bottom |
<!-- qd:typography -->
| Role | Family | Size / leading | Weight |
|---|---|---|---|
| Page heading | Source Sans 3 | 36px/1.2 | 400 |
| Section and book title | Source Sans 3 | 26px/1.2 | 400 |
| Card title | Source Sans 3 | 18px/1.2 | 400 |
| Body | Commissioner | 16px/1.45 | 400 |
| UI and buttons | Commissioner | 14px/1.45 | 400 |
| Meta and captions | Commissioner | 13px/1.4 | 400 |
| Emphasis (names, field labels) | Commissioner | 13px/1.45 | 500 |
<!-- qd:animation -->
| Where | Duration | Easing |
|---|---|---|
| Hover colour, border, press | 150ms | cubic-bezier(0.2, 0.8, 0.2, 1) |
| Card lift out | 150ms | ease-out |
| State change (shadow, tab border, step dots) | 200ms | cubic-bezier(0.2, 0.8, 0.2, 1) |
| Card lift in, tab underline, toast enter | 250ms | cubic-bezier(0.22, 1, 0.36, 1) |
| Book sheet and backdrop (desktop only) | 300ms | cubic-bezier(0.22, 1, 0.36, 1) |
| Cover image fade-in | 300ms | cubic-bezier(0.2, 0.8, 0.2, 1) |
| Spinner turn | 800ms | linear |
| Skeleton breathe | 1.6s | ease-in-out |
| New book glow | 2.4s | cubic-bezier(0.22, 1, 0.36, 1) |
<!-- qd:components -->
| Component | Canonical file | Required states | Anatomy | Variants |
|---|---|---|---|---|
| Button | src/components/Button.jsx | default, hover, focus-visible, disabled | `<Button variant icon>`: a native button with the variant's class (styles in src/styles.css, src/addbook.css), optional Hugeicons icon, text label | pill, primary, danger, danger-quiet, link, fab, back, close, Google sign-in |
| Input | src/components/Field.jsx | default, focus-visible, error | `<Field label hint error>`: `.field` with label, optional hint, the control, `.field-error` message (styles in src/addbook.css) | text, textarea, checkbox, select pill |
