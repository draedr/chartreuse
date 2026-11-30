# Chartreuse — Architecture & Technical Overview

Cross-cutting technical specification: repository layout, runtime topology,
build/deploy, configuration, and the main data flows. Backend and frontend
internals are in `backend/` and `frontend/`.

---

## 1. Technology stack

| Layer | Technology |
| --- | --- |
| Language | TypeScript 5.8 (strict, `noUncheckedIndexedAccess`), ES modules everywhere |
| Runtime | Node.js ≥ 22 |
| HTTP server | [Hono](https://hono.dev) 4 on `@hono/node-server` |
| Validation | Zod 3 (env, query strings, JSON bodies, card shape) |
| Database | PostgreSQL via [Drizzle ORM](https://orm.drizzle.team) (`drizzle-orm` + `pg` Pool); FTS via `tsvector` + GIN + the `unaccent_simple` text-search config |
| File watching | Chokidar 4 (polling mode) |
| Background scans | node-cron 4 (per-folder schedules) |
| Frontend | React 18, React Router 6, TanStack Query 5, Vite 6 |
| Styling | Tailwind CSS 4 (via `@tailwindcss/vite`), custom theme tokens |
| Markdown | `react-markdown` 10 (+ `rehype-raw` when HTML rendering is enabled) |
| Fonts | Lora (display), Inter (UI), JetBrains Mono (code) — self-hosted via `@fontsource-variable/*` |
| Tests | Vitest 3 (server only; integration suites use testcontainers + `postgres:18-alpine`) |
| Packaging | Multi-stage Dockerfile (`node:22-bookworm-slim`), Docker Compose (app + `postgres:18-alpine`), GHCR publish workflow |

---

## 2. Repository layout

npm workspace with three packages (`package.json` → `workspaces`):

```text
.
├── shared/                     @chartreuse/shared — API wire types only
│   └── src/types.ts            all request/response TypeScript interfaces
├── server/                     @chartreuse/server — API, importer, watcher, DB
│   ├── src/
│   │   ├── index.ts            process entry point (wiring + listen)
│   │   ├── config.ts           env parsing + settings-table overrides
│   │   ├── context.ts          AppContext interface (dependency bag)
│   │   ├── api/                Hono routers + row→wire serializers
│   │   ├── chats/parseChat.ts  SillyTavern .jsonl parser
│   │   ├── cli/import.ts       manual single-file import CLI
│   │   ├── db/                 connection, migrator, migrations/*.sql
│   │   ├── files/storage.ts    DATA_DIR layout (originals, avatars, chats, quarantine)
│   │   ├── importer/           PNG parsing, normalization, hashing, queue, repository
│   │   ├── search/ftsQuery.ts  safe FTS5 MATCH builder + bm25 weights
│   │   └── watcher/watcher.ts  folder watching + batching
│   ├── scripts/                copy-assets (migrations → dist), make-fixtures
│   └── test/                   Vitest suites + fixtures
├── web/                        @chartreuse/web — React SPA
│   ├── index.html              pre-paint theme script
│   └── src/
│       ├── main.tsx            providers (QueryClient, Router), font + CSS imports
│       ├── App.tsx             header/nav + route table
│       ├── api/client.ts       typed fetch wrapper + URL helpers
│       ├── components/         shared UI, filters, modals, editors
│       ├── pages/              one component per route
│       └── theme.css           Tailwind import, color tokens, markdown styles
├── scripts/import-st-personas.mjs   standalone SillyTavern persona importer
├── Dockerfile, docker-compose.yml, .dockerignore
├── .github/workflows/release-image.yml   build & push image to GHCR on release
├── .claude/launch.json         dev-server launch config (web, port 5173)
├── tsconfig.base.json          shared compiler options
└── .env.example                documented env defaults
```

`shared` is compiled to `shared/dist` and consumed by both `server` and `web`
as `@chartreuse/shared` (workspace symlink). It contains **types only** — no
runtime code — so the API contract is checked at compile time on both sides.

---

## 3. Runtime topology

```text
                          ┌──────────────────────── Node.js process ────────────────────────┐
  Browser (SPA) ──HTTP──▶ │ Hono app (api/app.ts)                                           │
                          │   /healthz, /api/*  ──▶ routers ──▶ PostgreSQL (pg Pool+Drizzle)│
                          │   /* (prod)          ──▶ static web/dist + SPA fallback         │
                          │                                                                 │
  Watch folders ──poll──▶ │ WatchService (chokidar, per kind) ──▶ ImportQueue (serial FIFO) │
  (cards, lorebooks)      │ cron schedules (node-cron, per kind) ──▶ full scans ──┐          │
                          │ POST /api/imports/upload ──────────────────────────┘          │
                          │                                     │                           │
                          │                     importFile → Repository (all DB writes)     │
                          │                                     │                           │
                          │                     Storage (DATA_DIR files) ◀─────────────────┘
                          └─────────────────────────────────────────────────────────────────┘
                                          │
                            PostgreSQL (docker compose `db`;
                            pool max 10 connections per app process)

Key properties:

- **One process, one writer path for imports.** All card/lorebook imports
  (watcher, cron scans, quarantine retry, UI upload) go through a single serial
  `ImportQueue`; each job runs in its own `setImmediate` macrotask so HTTP
  requests interleave between imports even during bulk drops.
- **Async DB.** The `pg` Pool is async; every entity write is wrapped in a
  transaction via `Repository.transaction()`. MVCC means readers never block
  the importer.
- **Background scans on timers.** Two node-cron schedules (one per kind,
  default `*/5 * * * *`) trigger full folder sweeps + deletion reconciliation,
  alongside the chokidar polling watchers. Schedules are Settings-managed and
  validated on save.
- **Personas, groups, chats, settings** are written directly by API handlers
  (not through the import queue) — they are small, user-driven writes.
- **Polling watcher.** Chokidar runs with `usePolling: true` because Docker
  bind mounts do not propagate inotify events.
- **Dev mode:** Vite dev server on `:5173` proxies `/api` to the API on
  `:3000` (override with `API_PROXY`). **Prod mode:** the API process serves
  the built SPA itself when `web/dist/index.html` exists (path from
  `WEB_DIST`, default `web/dist`).

---

## 4. Build, run, deploy

### 4.1 Scripts (root `package.json`)

| Script | Does |
| --- | --- |
| `npm run build` | Builds `shared` → `server` (tsc + copy migrations to `dist/db/migrations`) → `web` (tsc + vite build). Order matters: shared first. |
| `npm run dev:server` | `tsx watch server/src/index.ts` (API + watcher, auto-reload). |
| `npm run dev:web` | Vite dev server with `/api` proxy. |
| `npm test` | Vitest suites in `server/test` (spins up testcontainers Postgres; Docker required). |
| `npm run import -- <file> [card\|lorebook]` | Manual single-file import CLI. |

Server-only: `npm run start -w @chartreuse/server` runs `node dist/index.js`;
`npm run db:generate -w @chartreuse/server` regenerates the Drizzle SQL
migration from `schema.ts`.

### 4.2 Docker

- `Dockerfile` — 3 stages: `build` (full `npm ci` + `npm run build`), `deps`
  (`npm ci --omit=dev`), runtime (copies `node_modules`, `shared/dist`,
  `server/dist` + `server/drizzle.config.ts`, `web/dist`; runs as user `node`;
  `VOLUME /data`; `EXPOSE 3000`; `CMD node server/dist/index.js`). No build
  toolchain needed — `pg` is pure JS.
- Runtime env defaults in the image: `PORT=3000`, `DATA_DIR=/data`,
  `WATCH_CARDS_DIR=/watch/cards`, `WATCH_LOREBOOKS_DIR=/watch/lorebooks`,
  `SCAN_CRON_CARDS=*/5 * * * *`, `SCAN_CRON_LOREBOOKS=*/5 * * * *`,
  `WEB_DIST=/app/web/dist`, `NODE_ENV=production`. `DATABASE_URL` is provided
  by compose.
- `docker-compose.yml` — two services: `db` (`postgres:18-alpine`, named
  volume `chartreuse-pg`, `pg_isready` healthcheck) and `app` (builds the
  Dockerfile, `depends_on: db: service_healthy`, `DATABASE_URL` pointing at
  the db service, host port **3333 → container 3000**, named volume
  `chartreuse-data:/data`, bind mounts `./watch/cards` and
  `./watch/lorebooks`, `restart: unless-stopped`).
- `.github/workflows/release-image.yml` — on a published GitHub release,
  builds the Dockerfile and pushes `ghcr.io/<owner>/<repo>` tagged with the git
  tag, semver `X.Y.Z` and `X.Y`, and `latest`.

### 4.3 Graceful shutdown

On `SIGINT`/`SIGTERM` the server stops the cron schedules and watchers, then
ends the DB pool, then exits 0.

---

## 5. Configuration

### 5.1 Environment variables (`server/src/config.ts`)

| Variable | Default | Validation | Meaning |
| --- | --- | --- | --- |
| `PORT` | `3000` | positive int | HTTP listen port |
| `DATABASE_URL` | *(required)* | connection string | PostgreSQL connection (pool max 10) |
| `DATA_DIR` | `./data` | string → `path.resolve` | stored files (DB is in Postgres now) |
| `WATCH_CARDS_DIR` | `./watch/cards` | string → `path.resolve` | cards inbox |
| `WATCH_LOREBOOKS_DIR` | `./watch/lorebooks` | string → `path.resolve` | lorebooks inbox |
| `SCAN_CRON_CARDS` | `*/5 * * * *` | cron syntax | periodic full scans of the cards folder |
| `SCAN_CRON_LOREBOOKS` | `*/5 * * * *` | cron syntax | periodic full scans of the lorebooks folder |
| `RENDER_HTML` | unset (false) | `'true'` → true | initial value of the HTML-rendering setting |
| `WEB_DIST` | `web/dist` | path | where the built SPA is served from (read in `api/app.ts`) |
| `API_PROXY` | `http://localhost:3000` | URL | **web dev only** — Vite proxy target |

Relative paths resolve against the process working directory.

### 5.2 Settings precedence

On every boot, `applyStoredSettings()` inserts missing env values into the
`settings` table (so env only seeds **first** boot), then overlays the stored
values onto the config. Effective precedence:

**settings table > environment > built-in default**

Stored keys: `watch_cards_dir`, `watch_lorebooks_dir`, `scan_cron_cards`,
`scan_cron_lorebooks`, `render_html`. They are changed via `PUT /api/settings`;
folder/schedule changes restart the watchers and re-arm the cron schedules
live (schedules are validated with node-cron's validator on save). `PORT`,
`DATABASE_URL` and `DATA_DIR` are env-only.

> Consequence: changing `WATCH_CARDS_DIR` in the environment after the first
> boot has **no effect**; change it in the Settings page (or delete the row).

---

## 6. Data storage

Everything persistent lives in **PostgreSQL** (compose volume `chartreuse-pg`)
plus files under `DATA_DIR` (compose volume `chartreuse-data`):

```text
DATA_DIR/
├── originals/<sha256>.<png|json>  original card / standalone lorebook files, content-addressed
├── avatars/<characterId>.png      character avatar (copy of the card PNG)
├── avatars/persona-<id>.png       persona avatar
├── chats/<chatId>.jsonl           uploaded chat backups, byte-for-byte
└── quarantine/<ISO-ts>_<name>     copies of files that failed to parse
```

The watch folders are **inboxes**, not storage: deleting a file there never
deletes library data, and deleting library data never touches the watch folder.

---

## 7. Cross-cutting data flows

### 7.1 Watched file → library

1. Chokidar (polling) emits `add`/`change` → `WatchService.discovered()`;
   cron schedules (and manual rescans) walk the folders into the same path.
2. Cheap pre-check: skip if `sha256(bytes)` equals the stored `import_files.file_hash` for that path.
3. Paths are debounced (800 ms) into a per-kind batch; the kind's watcher is stopped for the batch.
4. Each path is enqueued on `ImportQueue` → `importFile()`:
   parse (PNG `tEXt` / JSON) → `normalizeCharacter|normalizeLorebook` →
   payload hash → dedup/update/insert inside a transaction → store original →
   store avatar → upsert `import_files` → append `import_log` → rewrite
   `search_tsv` (inside the same transaction).
5. Parse failure → quarantine (or retry after 5 s if the file is < 5 s old).
6. Batch done → watcher restarted (it re-emits `add` for all files, which the pre-check filters out).

### 7.2 UI upload → library

`ImportModal` → `POST /api/imports/upload` (multipart) → for each file,
`ctx.importUploadedCard` (enqueued on the same queue) validates it is a card,
dedupes on whole-file hash, writes it into the cards watch folder with a
collision-free name, then calls `importFile(..., {allowDuplicateSource: true})`.
When the watcher later sees the file, its `import_files` row already matches → skipped.

### 7.3 Search request

`LibraryPage` → URL params → `GET /api/characters?q=…` → `buildTsQuery()`
builds a quoted, prefix-matching (`:*`) tsquery (optionally column-scoped via
weighted per-column tsvector expressions) → SQL joins `characters` +
`search_tsv @@ to_tsquery('unaccent_simple', …)` with filters → ordered by
weighted `ts_rank_cd(…)` desc → `ts_headline()` with `\x01`/`\x02` markers →
frontend `Snippet` turns markers into `<mark>`.

### 7.4 Wire contract

Server serializers in `server/src/api/serialize.ts` convert DB rows (Drizzle
returns camelCase column keys; raw SQL rows stay snake_case — serializers
accept both) to wire objects typed by `@chartreuse/shared`. The frontend
client `web/src/api/client.ts` is typed with the same interfaces. **Changing a
wire type requires updating `shared/src/types.ts`, the serializer, and the
consumers; rebuild `shared` first.**

---

## 8. Security model

- **No authentication or authorization.** Anyone who can reach the port can
  read, upload, and delete. Deploy behind a trusted network or a reverse proxy
  with auth.
- **Untrusted content** (cards, chats) can carry HTML. The UI never uses
  `innerHTML`; raw HTML is rendered only when the user enables "Content
  rendering" (then via `rehype-raw`, which does not sanitize). Persona
  descriptions never render raw HTML.
- **SQL**: all values are bound parameters; only whitelisted identifiers
  (sort columns, FTS column names) are interpolated. FTS input is quoted so
  user text cannot inject tsquery operators.
- **Filesystem**: uploaded card filenames are reduced to a basename and
  sanitized (`/\<>:"|?*` → `_`) before being written into the watch folder;
  stored files use ids/hashes, never user-supplied paths. Download
  `Content-Disposition` headers are Latin-1 safe (ASCII fallback + RFC 5987 `filename*`).
- Settings can point the watchers at **any** directory the process can access.

---

## 9. Glossary

| Term | Meaning |
| --- | --- |
| **Card** | A character card file (PNG with metadata, or JSON). |
| **Spec** | `chara_card_v2` or `chara_card_v3` (V1 bare cards are stored as V2). |
| **Payload** | The parsed card / lorebook JSON (`raw_json`). |
| **file_hash / original_hash** | sha256 of the file bytes. |
| **source_hash** | sha256 of the *stable-stringified* payload (key-order independent); dedup key. |
| **Embedded lorebook** | `data.character_book` of a card, stored as a lorebook with `origin='embedded'` and `character_id` set. |
| **Standalone lorebook** | A lorebook imported from its own file (`origin='standalone'`). |
| **Batch** | A group of discovered files for one kind, imported while that kind's watcher is paused. |
| **Quarantine** | State of a file that failed to parse; a copy is kept in `DATA_DIR/quarantine`. |
| **Text length** | Sum of characters of prompt-relevant card fields (see functionality §3.2). |
| **Swipe** | One of several alternative generations of a chat message. |
| **`unaccent_simple`** | The PostgreSQL text-search configuration (simple dictionary + unaccent) used for all FTS queries and vectors. |
| **Scan schedule** | The per-folder cron expression (`SCAN_CRON_*` / `scan_cron_*` settings) that triggers periodic full folder sweeps. |
