# Chartreuse — Documentation Index

This folder is the reference documentation for **Chartreuse**, written to be fed
to an LLM (or a human) that needs to understand, operate, or modify the
application. Every page is self-contained and uses repo-relative file paths, so
a page can be pasted into a prompt on its own.

> **Source of truth:** the code. These docs describe the state of the `master`
> branch after the PostgreSQL rewrite (Drizzle ORM, tsvector FTS, cron scan
> schedules; commit range from `584c129`). If a doc and the code disagree, the
> code wins — and the doc should be fixed.

## What Chartreuse is (one paragraph)

Chartreuse is a **single-user, self-hosted library for SillyTavern content**:
character cards (PNG/JSON, spec V1/V2/V3), lorebooks / world-info files,
user-authored personas, and SillyTavern chat backups (`.jsonl`). Files dropped
into watch folders (or uploaded from the UI) are parsed, de-duplicated,
stored byte-for-byte, indexed with PostgreSQL full-text search (tsvector +
GIN), and browsed/searched through a React web UI. It runs as one Node.js
process (Hono API + folder watcher + cron scan scheduler + static SPA)
backed by a PostgreSQL database and a data directory, deployed together via
Docker Compose. There is **no authentication** — it is designed for a trusted
local network / single user.

## Page map

| Page | Audience | Contents |
| --- | --- | --- |
| [functionality.md](functionality.md) | Product / anyone | Functional specification: features, user workflows, business rules, limits. |
| [architecture.md](architecture.md) | Engineers | Monorepo layout, runtime topology, build & deploy, configuration, cross-cutting data flows, glossary. |
| **Backend** | | |
| [backend/overview.md](backend/overview.md) | Backend engineers | Server module map, bootstrap, `AppContext`, storage layout, conventions, testing, known quirks. |
| [backend/database.md](backend/database.md) | Backend engineers | Full SQLite schema, migrations, FTS5 indexing, invariants. |
| [backend/import-pipeline.md](backend/import-pipeline.md) | Backend engineers | Supported formats, PNG parsing, normalization, hashing & dedup, import outcomes, quarantine, watcher batching, uploads, CLI, persona import script. |
| [backend/api-reference.md](backend/api-reference.md) | Backend + frontend engineers | Every HTTP endpoint: params, bodies, responses, status codes; wire types. |
| **Frontend** | | |
| [frontend/overview.md](frontend/overview.md) | Frontend engineers | Stack, file layout, routing, data fetching & cache keys, API client, theming, conventions, known quirks. |
| [frontend/pages.md](frontend/pages.md) | Frontend engineers / product | Page-by-page specification of every screen (route, data, UI, interactions). |
| [frontend/components.md](frontend/components.md) | Frontend engineers | Shared components, hooks, and modals. |

## Recommended reading order for an LLM

1. `functionality.md` — what the system must do.
2. `architecture.md` — how the pieces fit.
3. The backend or frontend section relevant to the task.
4. `backend/api-reference.md` whenever a change crosses the HTTP boundary.

## Conventions used in these docs

- `path/to/file.ts` — repo-relative path.
- **MUST / MUST NOT** — invariants that existing code relies on; breaking them
  breaks behavior or data integrity.
- "Card" = a character card file; "character" = the imported database entity.
- "Lorebook" and "world info" are used interchangeably; "embedded" lorebooks
  live inside a card (`data.character_book`), "standalone" lorebooks are their
  own `.json` file.
