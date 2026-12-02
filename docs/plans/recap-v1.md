# Plan: GitHub Recap v1 (`recap-v1`)

Local-first, public "download & run" Next.js (App Router, TypeScript) + Tailwind + Vitest app. Metadata-only from the GitHub GraphQL API.

## Standalone PR Sequence

### PR 1 — Phase 0: Map & Guardrails
- **What & why:** Add `.gitignore`, `.env.example`, `.claude/settings.json`, `AGENTS.md`, `CLAUDE.md`, `ARCHITECTURE.md`, and `docs/plans/recap-v1.md` before writing application code.
- **Out of scope:** App code, npm packages, UI.
- **Zone:** Zone 1 (docs) + Zone 3 (`.gitignore`, `.claude/settings.json`).
- **Proof:** `git check-ignore .env.local` and `.claude/settings.local.json` match; JSON validation passes; diff review of every file.

### PR 2 — Vertical Slice: Personal Recap (3 Highlights + 1 Fun Fact)
- **What & why:** Minimal Next.js + Tailwind + Vitest scaffold. `src/github/` GraphQL `contributionsCollection` client (`queries.ts` + runtime scope check). `src/core/` pure math for **3 highlights** (total contributions, longest streak, busiest month) + **1 fun fact** (busiest single day). `/api/recap` + basic recap page using `DEFAULT_GITHUB_USERNAME` from `.env.local`. Add **Rung 2** boundary test (`src/core/` zero I/O/env/UI; UI zero token/GitHub imports) and query-safety test (zero mutations / file content fields). Live-verify minimum Fine-Grained PAT permissions on private repos.
- **Out of scope:** Full stat suite, username form, caching, Wrapped slide UI.
- **Zone:** Zone 2 + Zone 3 (`src/core/`, `src/github/`).
- **Proof:** Vitest unit + edge-case tests (0-activity, leap year, year boundary, ties) + boundary/query-safety tests (**0 skips**) + clean `npm run build` + live check on Samuel's account.

### PR 3 — Full Fun Stats Build-Out
- **What & why:** Build out all remaining v1 highlights, fun facts, and public baselines:
  - **Calendar & rhythm:** active days (`/ 365`), longest break/vacation, busiest day of week.
  - **Top repos & languages:** top 5 repos (`commitContributionsByRepository(maxRepositories: 100)`), top languages (commit-weighted, honestly labeled as active-repo languages).
  - **Activity mix & persona:** commits / PRs / issues / reviews breakdown, new repos created this year, deterministic **Developer Persona** badge (Weekend Warrior vs. Weekday Grinder, Shipper vs. Reviewer, Deep Focus vs. Repo Hopper).
  - **Public baseline comparisons:** live metadata comparison vs. 2–3 famous public repos (e.g., `vitejs/vite`, `facebook/react`) for the same year (cached).
  - **Inputs & resilience:** username + year picker, structured 404/empty/rate-limit/token error states, short in-memory TTL cache in `src/github/`.
- **Out of scope:** Wrapped animations/visual polish, public README packaging, code-reading LOC/hour stats.
- **Zone:** Zone 2 + Zone 3 (`src/core/` math & comparisons).
- **Proof:** Fixture & edge-case tests (>25 repos, private repos, no-language repos, 0-PR user, zero-division comparisons) + boundary/query-safety tests (**0 skips**) + `npm run build`.

### PR 4 — Spotify-Wrapped UI & Public Repo Polish
- **What & why:** Upgrade the recap view into a Spotify-Wrapped slide deck (click/keyboard nav, distinct vibrant slide themes, final summary card). Write a crisp public `README.md` with 60-second local setup, Fine-Grained PAT minimal-permission instructions, and privacy guarantee.
- **Out of scope:** `npx`/Docker packaging, shareable PNG/OG image export, database, OAuth hosting, global user percentiles.
- **Zone:** Zone 1 + Zone 2.
- **Proof:** `npm test` (**0 skips**), `npm run lint`, `npm run build`, and visual walkthrough of all slides.

---

## Later Ideas (Out of Scope for v1 — Candidate GitHub Issues)
- One-command CLI (`npx github-recap`) or `Dockerfile` packaging.
- Shareable recap card PNG / OG image export.
- Optional higher-permission tier (e.g., `Pull requests: Read-only` for PR lines `+X/-Y` & biggest PR).
- Global user percentile comparisons (only if a reliable, cited public dataset becomes available).
