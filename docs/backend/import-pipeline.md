# Backend — Import Pipeline & Watcher

How files become characters and lorebooks: parsing, normalization, hashing,
the import decision table, quarantine, the folder watcher and its batching,
UI uploads, the CLI, and the standalone persona import script.

Source: `server/src/importer/*`, `server/src/watcher/watcher.ts`,
`server/src/cli/import.ts`, `scripts/import-st-personas.mjs`.

---

## 1. Entry points

| Entry point | Calls | Options |
| --- | --- | --- |
| Watcher batch (new/changed file) | `importFile(deps, path, kind, { youngFileGraceMs: 5000 })` via queue | |
| Periodic / manual rescan | discovers files → same batch path; plus deletion reconciliation | |
| Quarantine retry (`POST /api/imports/quarantine/:id/retry`) | `watcher.enqueueSingle(path, kind, true)` → `importFile(..., { force: true })` | bypasses "unchanged" skip |
| UI upload (`POST /api/imports/upload`) | `queue.enqueue(() => importUploadedCard(deps, cardsDir, filename, bytes))` | `allowDuplicateSource: true` |
| CLI (`npm run import`) | `importFile(deps, absPath, kind)` directly (no queue, no watcher) | |

Every entry point except the CLI runs on the single `ImportQueue`.

---

## 2. Parsing

### 2.1 PNG cards (`pngText.ts`)

- Verifies the 8-byte PNG signature (else throws `not a PNG file`).
- Walks chunks (`length`, `type`, data, CRC); collects `tEXt` chunks as
  `{ keyword, text }` (latin1). Stops at `IEND` or at a truncated chunk
  (keeps what it has). CRCs are not validated.
- `readCardPayload()` picks keyword `ccv3` (case-insensitive) first, then
  `chara`; base64-decodes to a UTF-8 string. No chunk → throws
  `PNG has no character metadata (chara/ccv3 tEXt chunk)`. Bad base64 yields
  garbage that fails at `JSON.parse`.
- Only `tEXt` is read (not `zTXt`/`iTXt`).

### 2.2 Card kind selection

For `kind = 'card'`: extension `.png` (case-insensitive) → PNG path; anything
else → treated as JSON text. For `kind = 'lorebook'`: always JSON.

---

## 3. Normalization (`normalize.ts`, `coerce.ts`)

Principle: **tolerant** — coerce sloppy real-world data, throw only when the
payload is unrecognizable.

### 3.1 `normalizeCharacter(payload)`

1. **Wrapped card** if it matches `{ spec?: string, spec_version?: unknown, data: { name: string(min 1), … } }`:
   `data = payload.data`; `spec = 'chara_card_v3'` iff `payload.spec === 'chara_card_v3'`, else `chara_card_v2`;
   `specVersion = String(spec_version)` or `'3.0'`/`'2.0'`.
2. Else **bare V1** if it has top-level `name: string(min 1)` and no `data` key:
   `data = payload`, recorded as `chara_card_v2` / `2.0`.
3. Else throw `not a recognizable character card (missing data.name / name)`.
4. `name` trimmed; empty → throw `character card has an empty name`.
5. Fields via `asString` (numbers/booleans stringified, others → ''):
   description, personality, scenario, first_mes, mes_example, creator_notes,
   system_prompt, post_history_instructions, creator, character_version.
6. `alternate_greetings` via `asStringArray` (strings trimmed, blanks dropped).
7. `tags` via `asStringArray` then de-duplicated (exact-match `Set`; DB uniqueness is case-insensitive).
8. `extensions` via `asRecord` (non-objects → `{}`).
9. `character_book` (if not null/undefined) → `normalizeLorebook(book, name)`.
10. `raw = payload` (the **whole** original payload, stored as `raw_json`).

### 3.2 `normalizeLorebook(payload, fallbackName)`

Header: `name` (trimmed, else `fallbackName` — file stem for standalone,
character name for embedded), `description`, `scan_depth|scanDepth`,
`token_budget|tokenBudget`, `recursive_scanning|recursiveScanning`, `extensions`.

Entries — shape detected from `entries`:

| `entries` is… | Format | Field mapping |
| --- | --- | --- |
| **Array** | character_book | `id`→sourceUid, `keys`, `secondary_keys`, `content`, `comment` (or `name`), `enabled` (default true), `constant`, `selective`, `insertion_order`, `position` (string, kept as-is), `case_sensitive`, `priority`, `probability`. Order = array order. |
| **Object** (keyed by uid) | SillyTavern world-info | `uid` (or object key), `key`, `keysecondary`, `content`, `comment`, `disable` (inverted → enabled), `constant`, `selective`, `order`, numeric `position` → label (0 before_char, 1 after_char, 2 before_authors_note, 3 after_authors_note, 4 at_depth, 5 before_example_messages, 6 after_example_messages; unknown numbers kept as their string), `caseSensitive`/`case_sensitive`, `priority`, `probability`. **Sorted** by insertion order, then uid (numeric-aware). |
| anything else | — | throw `lorebook has no entries array/object` |

Unknown entry fields are preserved: merged into the entry's `extensions`
(stored as `extensions_json`). Numeric fields go through `asNumberOrNull`
(numeric strings accepted).

---

## 4. Hashing and identity (`hash.ts`)

| Hash | Computed from | Used for |
| --- | --- | --- |
| `fileHash` | `sha256(file bytes)` | "unchanged file" skip (`import_files.file_hash`), content-addressed originals, upload dedup (`characters.original_hash`). |
| `sourceHash` | `sha256(stableStringify(norm.raw))` — JSON with recursively sorted keys, `undefined` values dropped | Payload dedup (`characters.source_hash`, `lorebooks.source_hash`). Same card as PNG and JSON → same hash. |
| embedded book hash | `sha256(parentSourceHash + ':' + stableStringify(book.raw))` | Gives each character its own embedded lorebook row even if two cards embed identical books. |
| salted upload hash | `sha256(fileHash + ':' + sourceHash)` | When an upload carries a payload that already exists (but different file bytes), so it can be inserted as a separate character without violating `source_hash UNIQUE`. |

---

## 5. `importFile()` algorithm

```text
read bytes                         ── read error → {outcome:'error'} (not logged)
fileHash = sha256(bytes)
prior = import_files[path]
if prior && prior.file_hash == fileHash && !force → {outcome:'skipped'} (not logged)

try parse + normalize
catch:
   if youngFileGraceMs && (now - mtime) < grace → {outcome:'retry'} (not logged)
   else → QUARANTINE

sourceHash = hashPayload(norm.raw)
if card && allowDuplicateSource && a character already has sourceHash:
   sourceHash = sha256(fileHash:sourceHash)

TRANSACTION:
   existing = lookup by sourceHash   (skipped for cards when allowDuplicateSource)
   if existing                         → outcome 'duplicate', id = existing   (no DB entity change)
   elif prior points at an entity of the same type and prior.status != 'quarantined'
                                       → outcome 'updated', repo.update*(prior.entity_id)
   else                                → outcome 'imported', repo.insert*()
   storage.storeOriginal(fileHash, ext, bytes)           (idempotent)
   if PNG card && outcome != 'duplicate' → storage.storeAvatar(id, bytes)
   upsert import_files(path, kind, fileHash, sourceHash, entity, status=outcome)
   append import_log(action=outcome, detail=name, entity)
catch (DB error) → append import_log(action='error', detail=message) → {outcome:'error'}
```

**Outcomes** (`ImportOutcome`): `imported`, `updated`, `duplicate`,
`quarantined`, `error` (all logged), and the internal `skipped` / `retry`
(never logged).

**Quarantine**: copies the file to `DATA_DIR/quarantine/<ts>_<basename>`
(copy failures ignored), upserts `import_files` with `status='quarantined'`,
`error` = first 500 chars of the message, and logs `quarantined`. A
quarantined path is not retried until its bytes change or a forced retry is
requested. When a quarantined file is later fixed, it is imported as a **new**
entity (the "updated" branch excludes quarantined priors).

**Removal**: `markFileRemoved(repo, path, kind)` sets
`import_files.status='deleted'` (only if not already deleted) and logs
`removed`. **Entities are kept.**

**Character update** replaces greetings, tag links, and the embedded lorebook
contents wholesale and rewrites FTS. The embedded lorebook is **supposed to
keep its previous id** across in-place card updates, so `/lorebooks/:id` links
stay stable.

> **Known deviation:** `Repository.updateCharacter()` currently deletes the
> embedded lorebook row and inserts a new one, so the embedded lorebook gets a
> **new id** on every in-place card update. The intended behavior is to update
> the existing embedded lorebook row (as `updateLorebook()` does for standalone
> books) and only insert/delete when the card gains or loses its `character_book`.
**Lorebook update** replaces all entries and rewrites FTS.

---

## 6. UI upload: `importUploadedCard(deps, cardsDir, filename, bytes)`

1. Extension must be `.png` or `.json` (case-insensitive) → else
   `{ outcome:'error', error:'unsupported file type (expected .png or .json)' }`.
2. Parse + `normalizeCharacter` **before** writing anything; failure →
   `{ outcome:'error', error:'not a valid character card: …' }` (nothing
   written, nothing quarantined).
3. `fileHash` matches any `characters.original_hash` →
   `{ outcome:'duplicate', entityId }` (nothing written).
4. Write into `cardsDir` under a collision-free name: basename, characters
   `/\<>:"|?*` → `_`, trimmed (empty → `card.png`); if taken, `stem (1).ext`,
   `stem (2).ext`, …
5. `importFile(deps, dest, 'card', { allowDuplicateSource: true })`.

The HTTP layer (`api/imports.ts`) enforces ≤ 200 files and ≤ 20 MB per file,
and maps outcomes to `imported` (imported|updated), `duplicate`, `quarantined`,
`error`.

Because the upload's `import_files` row is written with the file's hash, the
watcher's later discovery of that same file is skipped.

---

## 7. `ImportQueue` (`queue.ts`)

- Promise chain; `enqueue(job)` appends a step that runs `job()` inside
  `setImmediate`, resolving/rejecting the returned promise with its result.
- The chain swallows rejections so one failing job never blocks later jobs.
- `size` = number of enqueued-but-unfinished jobs.
- Jobs are **async** functions (Postgres round-trips + `node:fs/promises`);
  yielding between jobs keeps the HTTP server responsive during bulk drops.

---

## 8. `WatchService` (`watcher/watcher.ts`)

### 8.1 Constants

| Constant | Value | Meaning |
| --- | --- | --- |
| `YOUNG_FILE_GRACE_MS` | 5 000 | Parse failures on files modified within this window are retried, not quarantined. |
| `RETRY_DELAY_MS` | 5 000 | Delay before re-discovering a `retry` file. |
| `DISCOVERY_DEBOUNCE_MS` | 800 | Quiet period before a set of discoveries becomes a batch. |
| `MAX_DEPTH` | 3 | Sub-folder depth for chokidar and the rescan walker. |
| chokidar | `usePolling: true`, `interval: 2000`, `binaryInterval: 3000`, `awaitWriteFinish: { stabilityThreshold: 1500, pollInterval: 300 }`, `ignoreInitial: false`, `depth: 3` | |

**Candidates**: basename not starting with `.`; cards: `.png`/`.json`;
lorebooks: `.json`.

### 8.2 Per-kind state

```ts
{ watcher: FSWatcher | null,
  pending: Set<string>,          // discovered, not yet batched
  flushTimer: Timeout | null,
  batch: { active, total, processed } }
```

### 8.3 Lifecycle

- `start()` — starts a chokidar watcher per kind (unless that kind is mid-batch)
  and arms the **cron scan schedules** (`scheduleCrons()`: one node-cron task
  per kind from `config.scanCronCards` / `config.scanCronLorebooks`; invalid
  expressions fall back to `*/5 * * * *` with a log line). Creates folders if
  missing. Because `ignoreInitial` is false, start-up emits `add` for every
  existing file, which doubles as the boot scan.
- Events: `add`/`change` → `discovered(path, kind)`; `unlink` → enqueue
  `markFileRemoved`.
- `discovered()` — ignore non-candidates and already-pending paths; pre-check
  `wouldImport` (async read + hash; false if hash equals the stored
  `import_files.file_hash` or the file is unreadable); add to `pending`;
  (re)arm the 800 ms debounce. Files discovered while a batch is active are
  dropped (the end-of-batch rescan re-discovers them).
- `flush(kind)` — if no batch is active and `pending` is non-empty: snapshot
  and clear `pending`, set `batch = { active:true, total:n, processed:0 }`,
  **stop the kind's chokidar watcher**, enqueue `importFile` for each path.
  Each completion increments `processed`; `retry` outcomes are re-fed to
  `discovered()` after 5 s. When `processed >= total` → `endBatch`.
- `endBatch(kind)` — `active=false`, restart the kind's watcher, and flush any
  discoveries that arrived during the batch (e.g. from a scheduled scan).
- `requestRescan(kinds?)` — walks the given folders (default both, depth 3)
  feeding `discovered()`, then enqueues a reconciliation job: for every
  non-deleted `import_files` row whose path is **under the current folder for
  its kind** and no longer exists, `markFileRemoved`. (Uploaded files live in
  the cards folder, so they are reconciled too; rows for paths outside the
  current folders — e.g. after a folder change — are left alone.) Cron tasks
  call this with a single kind; the manual endpoint calls it with both.
- `restart()` — `close()` then `start()` then `requestRescan()`; used when
  settings change (also re-arms the cron schedules).
- `close()` — stops the cron tasks, clears timers, closes watchers.
- `enqueueSingle(path, kind, force)` — one-off import outside batching (quarantine retry).
- `status()` → `ImportStatus` `{ card: KindProgress, lorebook: KindProgress }`
  with `active`, `total`, `processed` (of the current or last batch) and
  `watching` (`watcher !== null`).

Cards and lorebooks batch **independently**: a large card drop pauses only the
card watcher. Both kinds still share the one serial queue.

---

## 9. CLI (`src/cli/import.ts`)

```text
npm run import -- <file> [card|lorebook]
```

Kind defaults to `card` (pass `lorebook` explicitly for world-info JSON).
Loads env config (ignores stored settings), opens + migrates the DB, runs
`importFile` once, prints the `ImportResult` as JSON, exits 1 on `error`.
Runs outside the server's queue — Postgres handles the concurrent writes
(both use `characters.source_hash UNIQUE` for dedup), so a concurrent CLI
import against a live server is safe, though the two imports may interleave.

---

## 10. SillyTavern persona import script (`scripts/import-st-personas.mjs`)

Standalone Node ≥ 18 script, no dependencies; talks to a **running** server
over HTTP.

```text
node scripts/import-st-personas.mjs [userFolder] [endpoint] [--force]
```

1. Prompts for missing args; endpoint defaults to `http://localhost:3000`.
2. Reads `<userFolder>/settings.json`; uses top-level `personas` /
   `persona_descriptions` if `personas` is an object, else `power_user.*`.
   Fails if no personas.
3. `GET /healthz`; pages through `GET /api/personas?limit=100` collecting
   lower-cased names.
4. For each persona key (the key is the avatar filename): name =
   `personas[key]` (or the key), description = string or `.description`.
   Skips existing names unless `--force`. `POST /api/personas { name, description }`,
   then if `User Avatars/<key>` exists and is a PNG, `PUT /api/personas/:id/avatar`
   with `Content-Type: image/png`.
5. Prints a summary; exit code 1 if any persona failed.
