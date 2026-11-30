# Backend — Overview

Package `@chartreuse/server` (`server/`). A single Node.js process that hosts
the HTTP API (Hono), the folder watcher + cron scan scheduler, the serial
import queue, and (in production) the static SPA. Persistence is PostgreSQL
(Drizzle ORM over a `pg` Pool) plus files under `DATA_DIR`.

Related pages: [database.md](database.md) ·
[import-pipeline.md](import-pipeline.md) · [api-reference.md](api-reference.md).

---

## 1. Module map

| Path | Responsibility |
| --- | --- |
| `src/index.ts` | Entry point. Loads env config, opens + migrates the Postgres DB, applies stored settings, builds `AppContext`, creates `ImportQueue` + `WatchService`, wires context callbacks, starts the HTTP server, starts the watcher in the listen callback, handles SIGINT/SIGTERM (top-level `await`). |
| `src/config.ts` | Zod env schema → `Config`; `applyStoredSettings()` (seed + overlay from `settings` table); `saveSetting()` upsert. |
| `src/context.ts` | `AppContext` interface: `{ db, storage, config, repo }` plus optional late-bound callbacks set by `index.ts`. |
| `src/db/connection.ts` | `openDb({ url, max })` — `pg.Pool` + Drizzle instance carrying the schema; `db.migrate()` / `db.close()`; `MIGRATIONS_DIR`. |
| `src/db/schema.ts` | The Drizzle table definitions — single source of truth for the schema. |
| `src/db/migrations/*` | drizzle-kit-generated SQL (`0000_*.sql`) + hand-written `0001_fts_tsvectors.sql` (unaccent extension, `unaccent_simple` config, `search_tsv` columns + GIN indexes). See database.md. |
| `drizzle.config.ts` | drizzle-kit config (`npm run db:generate`). |
| `src/files/storage.ts` | `Storage` class: owns `DATA_DIR` sub-folders and every file path convention (async API). |
| `src/importer/pngText.ts` | Read-only PNG `tEXt` chunk walker; `readCardPayload()` (prefers `ccv3` over `chara`, base64-decodes). |
| `src/importer/coerce.ts` | Tolerant coercion helpers (`asString`, `asNumberOrNull`, `asBool`, `asBoolOrNull`, `asStringArray`, `asRecord`). |
| `src/importer/normalize.ts` | `normalizeCharacter()` and `normalizeLorebook()` → `NormalizedCharacter` / `NormalizedLorebook`. |
| `src/importer/hash.ts` | `sha256()`, `stableStringify()` (sorted keys), `hashPayload()`. |
| `src/importer/importFile.ts` | The import algorithm: `importFile()`, `importUploadedCard()`, `markFileRemoved()`, quarantine (all async). |
| `src/importer/repository.ts` | `Repository` — **all** entity writes (characters, lorebooks, personas, groups, chats, import bookkeeping) and `search_tsv` maintenance. |
| `src/importer/queue.ts` | `ImportQueue` — serial promise-chained FIFO, one job per `setImmediate`, async jobs. |
| `src/importer/exportWorldInfo.ts` | Converts a stored lorebook back into SillyTavern world-info JSON. |
| `src/watcher/watcher.ts` | `WatchService` — chokidar polling watchers per kind, debounced batching, **node-cron scan schedules per kind**, deletion reconciliation, status. |
| `src/search/ftsQuery.ts` | Safe tsquery builder, column lists, `ts_rank_cd` weights, `FTS_CONFIG`. |
| `src/chats/parseChat.ts` | SillyTavern `.jsonl` chat parser (`parseChat`, `ChatParseError`). |
| `src/api/app.ts` | `buildApp(ctx)` — mounts routers, `/healthz`, SPA static serving + fallback, global error handler. |
| `src/api/*.ts` | Routers: `characters`, `lorebooks`, `files` (avatars/exports), `chats`, `personas` (+ groups), `imports`, `settings` (+ tags, reindex). |
| `src/api/serialize.ts` | DB row → wire-type mappers (accepts both Drizzle camelCase and raw SQL snake_case keys, JSON columns parsed). |
| `src/cli/import.ts` | `npm run import -- <file> [card\|lorebook]` — standalone import without watcher/queue. |
| `scripts/copy-assets.mjs` | Post-`tsc` step copying `src/db/migrations` → `dist/db/migrations`. |
| `scripts/make-fixtures.ts` | Generates test fixtures (builds minimal PNGs with `tEXt` chunks). |

---

## 2. Bootstrap sequence (`src/index.ts`)

1. `loadEnvConfig()` — parse `process.env` with Zod (throws on invalid values).
2. `new Storage(dataDir)` — creates `originals/`, `avatars/`, `quarantine/`, `chats/`.
3. `openDb({ url })` → `await db.migrate()`.
4. `await applyStoredSettings(db, envConfig)` → effective `config`.
5. `new Repository(db)`; `ctx = { db, storage, config, repo }`.
6. `new ImportQueue()`, `new WatchService(ctx, queue)`.
7. Late-bind context callbacks:
   - `ctx.onSettingsChanged = () => watcher.restart()`
   - `ctx.requestRescan = () => watcher.requestRescan()`
   - `ctx.enqueueImport = (path, kind, force) => watcher.enqueueSingle(path, kind, force)`
   - `ctx.getImportStatus = () => watcher.status()`
   - `ctx.importUploadedCard = (filename, bytes) => queue.enqueue(() => importUploadedCard(...))`
8. `buildApp(ctx)` → `serve({ fetch, port })`; in the listen callback, `watcher.start()` (watchers + cron schedules).
9. Signal handlers: `watcher.close()` (stops cron + watchers) → `db.close()` → `process.exit(0)`.

The callbacks are **optional** in `AppContext` so tests can build the app
without a watcher; routes that need them return `503` when they are absent
(`/imports/upload`, `/imports/rescan`, `/imports/quarantine/:id/retry`), and
`/imports/status` returns idle progress.

---

## 3. HTTP layer conventions

- **Router mounting order matters** (`api/app.ts`): `filesRoutes` and
  `chatsRoutes` are mounted at `/api` *before* `/api/characters` so that
  concrete paths like `/characters/:id/avatar`, `/characters/:id/export`,
  `/characters/:id/chats` win over the characters router's `/:id`.
- **Validation**: query strings and JSON bodies are parsed with Zod
  `safeParse`; failures return `400 { error, issues }`. Invalid JSON returns
  `400 { error: 'invalid JSON body' }`.
- **Errors**: JSON body `{ error: string }` with status 400/404/409/410/413/503.
  Unhandled exceptions are caught by `app.onError` → logged as
  `[api] METHOD path:` and returned as `500 { error: 'internal error' }`.
- **Ids** come from path params via `Number(...)`; a non-numeric id yields
  `NaN`, which matches no row → `404`.
- **Pagination**: `page` (≥1, default 1) and `limit` (1–100, default 24; imports
  log 1–200, default 50). Responses use `Paginated<T> = { items, total, page, limit }`.
- **Writes** go through `repo.transaction(() => …)`.
- **Binary responses** use `c.body(new Uint8Array(buf), 200, headers)`; avatars
  set `Cache-Control: private, max-age=86400` (clients cache-bust with `?v=updatedAt`).
- **Downloads** build `Content-Disposition` with an ASCII-only quoted
  `filename` (non-printable/non-ASCII/`"`/`\` → `_`) plus RFC 5987
  `filename*=UTF-8''…`. (The helper is duplicated in `files.ts` and `chats.ts`.)
- **SPA serving**: if `WEB_DIST/index.html` exists, `serveStatic` serves assets
  and `app.get('*')` returns `index.html` for client routes. Unknown `/api/*`
  paths therefore also fall through to `index.html` (HTTP 200, HTML) in
  production.

---

## 4. Storage conventions (`src/files/storage.ts`)

| Method | Path | Notes |
| --- | --- | --- |
| `storeOriginal(hash, ext, bytes)` / `originalPath()` | `originals/<sha256>.<png\|json>` | Content-addressed and idempotent (write skipped if exists; `wx` flag). Shared between rows with the same file bytes; **never deleted** by the app. |
| `storeAvatar(id, png)` / `avatarPath()` / `removeAvatar()` | `avatars/<characterId>.png` | Written on import/update of a PNG card (not for duplicates). |
| `storePersonaAvatar()` / `personaAvatarPath()` / `removePersonaAvatar()` | `avatars/persona-<id>.png` | Prefix avoids collisions with character ids. |
| `storeChat()` / `chatPath()` / `removeChat()` | `chats/<chatId>.jsonl` | Byte-for-byte upload. |
| `quarantine(sourcePath)` | `quarantine/<ISO timestamp with :. → ->_<basename>` | Copy, not move. |
| `ready_()` | — | Resolves once the directory layout exists (all methods await it internally). |

All methods are **async** (`node:fs/promises`). The DB no longer lives here —
PostgreSQL is external (compose `db` service).

Deletion of files is done at the API layer after the DB row is gone
(characters → avatar + chat files; personas → avatar; chats → file).

---

## 5. Repository (`src/importer/repository.ts`)

The single place where DB writes happen (API routes do their own **reads**).
Grouped methods (all async, Drizzle query builder + parameterized raw SQL):

- **Lookups**: `findCharacterIdByHash(sourceHash)`,
  `findCharacterIdByOriginalHash(fileHash)`, `findLorebookIdByHash(sourceHash)`,
  `getImportFile(path)` (maps the Drizzle camelCase row back to the
  snake_case `ImportFileRow` shape), `listActiveImportFiles()`.
- **Characters**: `insertCharacter`, `updateCharacter` (replaces greetings,
  tag links and embedded lorebook wholesale), `deleteCharacter`. Both insert
  and update compute `text_length` and rewrite `search_tsv`.
- **Lorebooks**: `insertLorebook`, `updateLorebook` (replaces entries),
  `deleteLorebook`; entries also populate `entry_keys`.
- **FTS**: `reindexCharacterFts(id)` / `reindexLorebookFts(id)` (private,
  `UPDATE … SET search_tsv = (weighted vector)`), `rebuildFts()`.
- **Personas**: `insertPersona`, `updatePersona`, `deletePersona`,
  `setPersonaAvatar`, `addPersonaCharacter`, `removePersonaCharacter`,
  `replacePersonaCharacters` (all link changes bump `personas.updated_at`).
- **Groups**: `insertPersonaGroup`, `updatePersonaGroup` (partial set),
  `deletePersonaGroup`.
- **Chats**: `insertChat`, `renameChat`, `deleteChat`.
- **Import bookkeeping**: `upsertImportFile` (keyed by `path`),
  `markFileDeleted(path)`, `appendLog(row)`.
- `embeddedBookHash(parentSourceHash, bookRaw)` — exported helper; salts the
  embedded book hash with the parent card's hash so identical books in two
  cards get separate rows.
- Tag inserts use `ON CONFLICT (lower(name)) DO NOTHING` against the
  case-insensitive unique index.

**Invariant:** any code path that inserts or updates a character or lorebook
MUST rewrite its `search_tsv` column in the same transaction (there are no
triggers). Use the repository methods rather than raw SQL.

---

## 6. Testing

- Runner: Vitest (`server/vitest.config.ts`, `test/**/*.test.ts`,
  `pool: 'forks'`); `npm test` from the root.
- **Database**: integration suites call `createTestDb()` from `test/helpers.ts`,
  which starts (once per run) a throwaway **testcontainers**
  `postgres:18-alpine` container via `startPostgres()`, creates an isolated
  database, and applies migrations. `stopPostgres()` in `afterAll` stops the
  container. Docker must be available on the host.
- Fixtures: `server/test/fixtures/` (`v2_card.json`, `v1_bare.json`,
  `charbook_standalone.json`, `worldinfo_standalone.json`, `malformed/*`) plus
  PNGs generated by `npx tsx server/scripts/make-fixtures.ts`.
- API tests build the app with `buildApp(ctx)` against a `createTestDb()` db
  and a temp `DATA_DIR`, and call `app.request(...)` — no network, no watcher
  (callbacks are stubbed where needed).

| Suite | Covers |
| --- | --- |
| `pngText.test.ts` | PNG chunk extraction, `ccv3` precedence, truncated PNGs, non-PNG input, missing chunk, bad base64. |
| `normalize.test.ts` | V2/V1 normalization, tag dedup, both lorebook shapes, name fallback, stable hashing. |
| `importFile.test.ts` | Import, skip-unchanged, duplicate, in-place update, quarantine, young-file retry, content-addressed originals, deletion semantics, FTS (`search_tsv`) after delete. |
| `imports-upload.test.ts` | Upload endpoint: new card, byte-identical duplicate, same payload/different file → separate card, PNG avatar, rejects non-cards and bad extensions, multi-file, empty request. |
| `ftsQuery.test.ts` | Prefix terms, AND, phrases, empty input, column scoping, fuzzing that no generated tsquery can smuggle operators. |
| `api-roundtrip.test.ts` | Characters (filters, field scope, tag modes, length, raw, export byte-identity, non-ASCII filenames, 400s), lorebooks (origin/key filters, export conversion, 409 on embedded delete), imports log/quarantine/status, FTS after delete. |
| `chats-api.test.ts` / `parseChat.test.ts` | Chat lifecycle, rename, validation, 404s, cascade; parser edge cases. |
| `personas-api.test.ts` | Groups lifecycle + color validation, persona CRUD, ILIKE escaping, sorting, partial updates, group delete → ungrouped, snippets. |
| `settings-api.test.ts` | `renderHtml` default/persist/reject, cron schedule validation (`scan_cron_cards`). |

There are no frontend tests.

---

## 7. How to extend (recipes)

**Add a column to an entity**
1. Add it to `server/src/db/schema.ts`, then `npm run db:generate` to emit a new
   generated migration (never edit an applied one).
2. Update `Repository` insert/update values.
3. If searchable, extend the weighted `setweight(...)` expression in
   `Repository` + the column expr helpers in the API routers, add it to
   `CHARACTER_FTS_COLUMNS`/`LOREBOOK_FTS_COLUMNS` **and the matching rank
   weights** in `search/ftsQuery.ts` (same order!), and to the frontend
   `SEARCHABLE_FIELDS`.
4. Add it to `shared/src/types.ts` and `api/serialize.ts`.

**Add an endpoint**
1. Add a handler in the right router (or a new router mounted in `api/app.ts`,
   minding mount order for overlapping paths).
2. Validate with Zod; return `{ error }` on failure.
3. Add the wire type to `shared`, a method to `web/src/api/client.ts`, and a test using `app.request`.

**Support a new import format**
Extend `normalizeCharacter`/`normalizeLorebook` (keep it tolerant; throw only
when the payload is unrecognizable) and add fixtures + tests. Everything
downstream consumes the normalized shape.

---

## 8. Known quirks and gaps (as of `584c129`)

- The root `README.md` API table omits chats, `/imports/upload`, and the
  persona ↔ character link endpoints; [api-reference.md](api-reference.md) is complete.
- `PUT /api/persona-groups/:id` returns the raw row `{ id, name, color }` (no
  `personaCount`), unlike `POST` which returns `PersonaGroupWithCount`.
- `ImportUploadResult.name` is declared in `shared` but never populated by the server.
- Upload outcome `updated` is reported to the client as `imported`.
- Deleting a character leaves its `import_files` row (status unchanged) and its
  content-addressed original; the watched file is therefore not re-imported
  unless its bytes change.
- In production, unknown `/api/*` routes return the SPA HTML with 200 instead of a JSON 404.
- The `Content-Disposition` helper is duplicated in `api/files.ts` and `api/chats.ts`.
- `search_tsv` is rewritten with `sql.raw(...)` interpolating only internal
  constant SQL (never user input) — safe but not refactor-friendly; keep it
  in the Repository.
