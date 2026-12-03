# AGENTS.md — GitHub Recap

Read `ARCHITECTURE.md` and the active plan in `docs/plans/` before touching code.

## Workflow (RPI Inner Loop)
1. **Research (read-only):** Inspect `ARCHITECTURE.md`, callers, imports, and real code. Zero edits.
2. **Plan (locked contract):** One focused, shippable PR naming: what changes & why, **what is OUT of scope**, review Zone, and proof. Wait for human approval before coding.
3. **Implement & Prove:** Execute end-to-end and run real checks (0 skipped tests, clean build). Pause only for surprises, judgment calls, or behavior changes.
4. **Skeptical Review & Garden:** Review `git diff --stat` and Zone 3 files closely; triage out-of-scope discoveries into GitHub Issues (`idea`, `cleanup`, or `audit`); merge and reset branch/chat.

## Fix Highest Rung First (3-Rung Correction Ladder)
1. **Code / Structure:** Delete dead code, keep one source of truth, keep pure logic in `src/core/`.
2. **Mechanical Check:** Enforce rules via Vitest boundary/query-safety tests, TypeScript, lint, and `.claude/settings.json`.
3. **Prose Last:** Add rules here only for taste/judgment a machine cannot check.

## Hard Repo Rules
- **Metadata only — never read source code:** All GitHub GraphQL queries live in `src/github/queries.ts` and must contain zero mutations and zero file/blob/diff content fields.
- **Minimal token permissions:** Local-first `.env.local` PAT only; refuse/warn on over-scoped write tokens; `GITHUB_TOKEN` must never reach browser/UI bundles.
- **One home for math:** All stat math lives in pure `src/core/` (zero I/O, zero `process.env`, zero Next/React imports). UI renders Recap JSON only.
- **Honest stats:** Never fabricate global percentiles or mislabel repo-level language weights as per-commit languages.
- **3-Zone Review:** Zone 1 (docs/copy/styling), Zone 2 (plumbing/UI wiring/tests), **Zone 3 Crown Jewels** (`src/core/` math, `src/github/` token/query boundaries, `.claude/settings.json`, `.gitignore` — line-by-line review + edge-case tests).

## Local Proof Commands
*(Active once PR 2 scaffolds Next.js + Vitest)*
- `npm test` — unit, edge-case, boundary, and query-safety tests (**0 skips**)
- `npm run lint` — lint & type checks
- `npm run build` — production Next.js build

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
