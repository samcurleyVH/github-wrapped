# ARCHITECTURE.md — GitHub Recap

A local-first, "download & run" Spotify-Wrapped-style year-in-review for GitHub accounts. Uses **metadata only** from the GitHub GraphQL API and never reads or analyzes source code.

## Buckets (5)

| Bucket | Path | Responsibility | Hard Wall |
| --- | --- | --- | --- |
| **GitHub Fetch** | `src/github/` | GraphQL client, all queries in `queries.ts`, runtime token scope check, response normalization, short in-memory TTL cache | Server-only (`import "server-only"`). No stat math. |
| **Core Stats** | `src/core/` | Pure TypeScript math: highlights, streaks, longest break, top repos/languages, persona & fun facts, public repo comparisons | **Zero I/O, zero `process.env`, zero Next/React imports** (enforced by boundary test). |
| **API Route** | `src/app/api/` | Thin HTTP route `/api/recap` validating `username` & `year`, orchestrating `github -> core`, mapping 404 / rate-limit / token errors | Glue only. No stat math. |
| **UI** | `src/app/`, `src/components/` | Username/year picker and Spotify-Wrapped slide deck | Renders Recap JSON only. Zero stat math, zero `GITHUB_TOKEN`, zero direct GitHub calls. |
| **Tests & Guardrails** | `tests/` | Synthetic fixture & edge-case tests for `src/core/`, plus **Rung 2** bucket-boundary and query-safety tests | 0 skips; fails automatically if bucket walls or metadata-only guarantees break. |

## Data Flow

```mermaid
flowchart LR
  User["Local Browser (localhost:3000)"] -->|"GET /api/recap?username=&year="| API["API Route (src/app/api)"]
  API --> Fetch["GitHub Fetch + Scope Check + Cache (src/github)"]
  Token[".env.local (GITHUB_TOKEN)"] -.->|"server-only, never leaves machine"| Fetch
  Fetch -->|"GraphQL POST (queries.ts — metadata only)"| GH["GitHub GraphQL API"]
  GH -->|"Calendar & repo metadata"| Fetch
  Fetch -->|"Normalized snapshot"| Core["Pure Stat Math (src/core)"]
  Core -->|"Recap JSON"| API
  API -->|"JSON response"| UI["Wrapped Slide UI (src/components)"]
```

## Entry Points & Screens
- `/` — Local web UI: enter a GitHub username + year (or use `DEFAULT_GITHUB_USERNAME`) and step through Wrapped recap slides.
- `GET /api/recap?username=<login>&year=<YYYY>` — Computes and returns `Recap` JSON or structured error (`400`, `401`, `404`, `429`).

## Minimal Permission Guarantee (3 Layers)
1. **GitHub-enforced ceiling:** Users generate their own short-lived Fine-Grained PAT with **`Metadata: Read-only`** only (zero `Contents`, zero `Write`).
2. **Runtime scope guard (`src/github/`):** Inspects GitHub's `x-oauth-scopes` header and refuses/warns loudly if an over-scoped classic write token is supplied.
3. **Auditable queries + test:** All GraphQL queries live in `src/github/queries.ts`; a Vitest guardrail asserts zero mutations and zero file/blob/diff fields.

## Zone 3 Crown Jewels (Deep Review Required)
1. **Stat calculations (`src/core/`)** — Silent wrong numbers: streak off-by-one, leap year / Dec 31–Jan 1 boundaries, UTC date parsing drift, 0-contribution accounts, repo-level language weighting, tie-breaking, zero-division in comparisons.
2. **Token & query boundary (`src/github/`, `.env*`, `next.config.*`, `.claude/settings.json`, `.gitignore`)** — Secret leaks to browser bundles/git/logs, over-scoped token acceptance, or accidental non-metadata GraphQL fields.
