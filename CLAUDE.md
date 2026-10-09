# My Bookshelf

Read docs/PLAN.md before working on any phase. Update its checklist when a phase is merged.

## How to make changes
- Never commit directly to `main`.
- For every change I ask for:
  1. Make sure `main` is up to date (`git checkout main && git pull`).
  2. Create a new branch with a short descriptive name (e.g. `fonts-gfs-didot`, `hi-res-covers`).
  3. Make the change.
  4. Check the site at phone width and desktop width.
  5. Commit with a clear message, push the branch, and open a pull request with `gh pr create`.
  6. In the PR description, explain in plain language what changed and why. For visual changes, include before/after screenshots.
  7. Give me the PR link.
- Every PR gets a Vercel preview link. Include it in the PR description.
- Don't merge pull requests yourself. I'll review and merge them on GitHub.
- If I ask for fixes on an open PR, push them to the same branch instead of opening a new PR.

## Project notes
- React + Vite app. Run locally with `npm run dev`. Book data lives in Supabase.
- The covers in legacy/covers/ named shell-seekers-gr.jpg, the-island-gr.jpg, sleeping-tiger-gr.jpg, schopenhauer-cure-gr.jpg, woman-in-the-library-gr.jpg and blue-bedroom-gr.jpg are photos of my own books (also uploaded to Supabase Storage). Never overwrite or re-download them.
- This is a personal showcase among friends, not a shop: no prices, carts, ratings or shop-style search/sorting. The only filters are the ones in docs/PLAN.md (friend and category on the Friends tab).
<!-- design-fleet:entry:start -->
@VISION.md

VISION.md is the binding design contract for this project when present. It overrides design-taste, the Design Fleet defaults and the existing code's conventions; where it is silent or absent, follow the existing code's conventions, then design-taste, then package rules. Read .claude/rules/_design-fleet-overview.md for Fleet procedures. Follow existing user authorization within host policy.
<!-- design-fleet:entry:end -->
