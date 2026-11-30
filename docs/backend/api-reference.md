# Backend — HTTP API Reference

Base URL: the server origin (default `http://localhost:3000`; Docker Compose
maps it to `:3333`). All API routes are under `/api` except `/healthz`.
No authentication. JSON in/out unless stated. Wire types are defined in
`shared/src/types.ts` (reproduced in §10).

**Common error shape**: `{ "error": string, "issues"?: ZodIssue[] }`.
**Common statuses**: `400` validation / bad body, `404` not found, `409`
conflict, `410` file missing from storage, `413` too large, `503` importer /
watcher not wired, `500` `{ error: 'internal error' }`.

**Pagination params** (where noted): `page` int ≥ 1 (default 1), `limit` int
1–100 (default 24). Response: `Paginated<T> = { items: T[], total, page, limit }`.

---

## 1. Health

### `GET /healthz`
`200 { "ok": true }`

---

## 2. Characters — `server/src/api/characters.ts`

### `GET /api/characters`
List / search / filter characters.

| Param | Type | Notes |
| --- | --- | --- |
| `q` | string | Full-text query. Bare words = prefix match, all ANDed; `"…"` = exact phrase. Input with no letters/digits → ignored (browse mode). |
| `fields` | csv | Restrict `q` to these FTS columns: `name, creator, tags, description, personality, scenario, first_mes, mes_example, alternate_greetings, creator_notes, system_prompt, post_history_instructions`. Unknown names ignored; all/none = all columns. |
| `tags` | csv | Include tags (exact name, case-insensitive via NOCASE). |
| `tags_mode` | `all` (default) \| `any` | `all`: character has every tag; `any`: at least one. |
| `exclude_tags` | csv | Exclude characters having any of these tags. |
| `creator` | string | Exact creator, case-insensitive. |
| `has_lorebook` | `true` \| `false` | Has / has no lorebook (any origin linked to the character). |
| `spec` | `chara_card_v2` \| `chara_card_v3` | |
| `min_length`, `max_length` | int ≥ 0 | Inclusive bounds on `textLength`. |
| `sort` | `name` \| `created_at` \| `updated_at` \| `text_length` \| `relevance` | Default: `relevance` when `q` matched, else `updated_at`. `relevance` without `q` falls back to name. |
| `order` | `asc` \| `desc` | Default: `asc` for name/relevance, `desc` otherwise. |
| `page`, `limit` | | Pagination (limit ≤ 100, default 24). |

`200 Paginated<CharacterSummary>`. When `q` is active each item may carry
`snippet` — text with matches wrapped in `\u0001` … `\u0002`.
`400` for invalid enum/number params.

### `GET /api/characters/:id`
`200 CharacterDetail` (tags sorted by name; greetings in order; `lorebooks`
= all lorebooks with this `character_id`; `personas` = connected personas
sorted by name with group name/color). `404`.

### `GET /api/characters/:id/raw`
`200` the stored `raw_json` verbatim (`Content-Type: application/json`) — the
parsed card payload. `404`.

### `GET /api/characters/:id/avatar` — `api/files.ts`
`200 image/png` (`Cache-Control: private, max-age=86400`). `404 { error: 'no avatar' }`
if `has_avatar = 0` or the file is missing. Clients append `?v=<updatedAt>` to bust caches.

### `GET /api/characters/:id/export` — `api/files.ts`
`200` original file bytes, byte-identical to the import (`image/png` or
`application/json`), `Content-Disposition: attachment` with the original
filename. `404` unknown id; `410 { error: 'original file missing from storage' }`.

### `DELETE /api/characters/:id`
Deletes the character and (by cascade) greetings, tag links, embedded
lorebooks + entries + FTS rows, chats, persona links; then removes the avatar
file and chat files. The original file and the watch-folder file are kept.
`200 { ok: true }`, `404`.

---

## 3. Lorebooks — `server/src/api/lorebooks.ts`

### `GET /api/lorebooks`

| Param | Type | Notes |
| --- | --- | --- |
| `q` | string | Full-text query over `name, description, entry_keys, entry_content, entry_comments`. |
| `fields` | csv | Restrict to a subset of those columns. |
| `origin` | `embedded` \| `standalone` | |
| `character_id` | int | Lorebooks of one character. |
| `key` | string | Has an entry with this exact key (primary or secondary, case-insensitive). |
| `sort` | `name` \| `created_at` \| `updated_at` \| `entry_count` \| `text_length` \| `relevance` | Default: `relevance` with `q`, else `name`. |
| `order` | `asc` \| `desc` | Default `asc` for name/relevance, `desc` otherwise. |
| `page`, `limit` | | ≤ 100, default 24. |

`200 Paginated<LorebookSummary>` (`textLength` = sum of entry content lengths;
`character` = owning character for embedded books, else null; optional `snippet`).

### `GET /api/lorebooks/:id`
`200 LorebookDetail` with `entries` ordered by `positionIdx`. `404`.

### `GET /api/lorebooks/:id/export` — `api/files.ts`
- Standalone with a stored original → original bytes (`application/json`, original filename).
- Embedded, or original missing → generated world-info JSON (pretty-printed),
  filename `<name>.json`:

```json
{
  "name": "…", "description": "…",
  "scan_depth": 4, "token_budget": 2048, "recursive_scanning": true,
  "entries": {
    "0": { "uid": 0, "key": [], "keysecondary": [], "comment": "", "content": "",
           "constant": false, "selective": false, "order": 100, "position": 0,
           "disable": false, "probability": 100, "useProbability": false,
           "caseSensitive": true }
  }
}
```
(`scan_depth`/`token_budget`/`recursive_scanning`/`caseSensitive` only when
non-null; `position` label → number, unknown numeric strings kept, else 0;
`probability` defaults to 100 and `useProbability` = probability was set.)
`404`.

### `DELETE /api/lorebooks/:id`
Standalone only. `200 { ok: true }`; `404`; `409 { error: 'embedded lorebooks belong to their character; delete the character instead' }`.

---

## 4. Tags & admin — `server/src/api/settings.ts`

### `GET /api/tags`
`200 TagCount[]` — tags with ≥ 1 character, sorted by count desc then name.

### `POST /api/admin/reindex`
Synchronously rebuilds both FTS tables. `202 { ok: true }`.

---

## 5. Settings — `server/src/api/settings.ts`

### `GET /api/settings`
`200 Settings` (effective values + counts of characters, lorebooks, quarantined files).

### `PUT /api/settings`
Body (all optional, at least one required):

```ts
{ watchCardsDir?: string; watchLorebooksDir?: string;   // non-empty; resolved to absolute, created if missing
  scanCronCards?: string; scanCronLorebooks?: string;   // cron expressions (validated with node-cron)
  renderHtml?: boolean }
```

Persists to the `settings` table and updates the live config. Folder or
schedule changes **await** a watcher restart (watchers re-armed + cron
re-scheduled + rescan); `renderHtml` alone does not restart. `200 Settings`;
`400` invalid body, directory cannot be created, or invalid cron expression.

---

## 6. Chats — `server/src/api/chats.ts`

### `GET /api/characters/:id/chats`
`200 ChatSummary[]` newest first (`created_at DESC, id DESC`). `404 { error: 'character not found' }`.

### `POST /api/characters/:id/chats`
`multipart/form-data` with field `file` (a SillyTavern `.jsonl`, ≤ 50 MB).
Validated with `parseChat` (see §6.1). Row inserted, then bytes written to
`DATA_DIR/chats/<id>.jsonl` (row rolled back if the write fails).
Filename defaults to `chat.jsonl` if missing.
`201 ChatSummary`; `400` not multipart / missing file / `not a valid SillyTavern chat: …`;
`404` character; `413` too large.

### `GET /api/chats/:chatId`
`200 ChatDetail` (summary + parsed `messages`). `404`; `410` file missing.

### `GET /api/chats/:chatId/download`
`200` original bytes, `Content-Type: application/json`, attachment with
`originalFilename`. `404`; `410`.

### `PATCH /api/chats/:chatId`
Body `{ originalFilename: string }` (trimmed, 1–500). Renames the display /
download name only. `200 ChatSummary`; `400`; `404`.

### `DELETE /api/chats/:chatId`
`200 { ok: true }` (row + file removed); `404`.

### 6.1 Chat parsing rules (`chats/parseChat.ts`)
- Split on newlines, trim, drop blank lines; **every** remaining line must be a
  JSON object (else `line N is not a JSON object`). Empty → `file is empty`.
- First line is metadata if it has no `mes` and has any of `chat_metadata`,
  `user_name`, `create_date` → `userName`, `characterName`, `createDate`.
- Messages = remaining objects with a `mes` key: `name`, `is_user`,
  `is_system` (strict `=== true`), `send_date`, `mes`, `swipes` (strings only),
  `swipe_id` (number, default 0), `extra.model`. None → `no chat messages found`.

---

## 7. Personas — `server/src/api/personas.ts`

### `GET /api/personas`

| Param | Type | Notes |
| --- | --- | --- |
| `q` | string | Case-insensitive substring (`LIKE`, with `\ % _` escaped) on name **or** description. |
| `group_id` | int | Only personas in this group. |
| `sort` | `name` (default) \| `created_at` \| `updated_at` | |
| `order` | `asc` \| `desc` | Default `asc` for name, `desc` otherwise. |
| `page`, `limit` | | ≤ 100, default 24. |

`200 Paginated<PersonaSummary>` (`descriptionSnippet` = first 200 chars + `…`).

### `POST /api/personas`
```ts
{ name: string;            // trimmed, 1..500, required
  subtitle?: string;       // trimmed, ≤500, default ''
  description?: string;    // markdown, ≤500 000, default ''
  groupId?: number | null; // must exist
  characterIds?: number[]  // ≤500, all must exist; replaces links
}
```
`201 PersonaDetail`; `400` validation or `unknown group id N` /
`unknown character id(s): …`.

### `GET /api/personas/:id`
`200 PersonaDetail` (characters sorted by name). `404`.

### `PUT /api/personas/:id`
Same fields as POST, all optional (≥ 1 required). Omitted fields keep their
value; `groupId: null` clears the group; `characterIds` (even `[]`) replaces
all links. `200 PersonaDetail`; `400`; `404`.

### `DELETE /api/personas/:id`
Removes row (links cascade) and avatar file. `200 { ok: true }`; `404`.

### `POST /api/personas/:id/characters/:characterId`
Idempotent link. `200 { ok: true }`; `404 { error: 'persona not found' | 'character not found' }`.

### `DELETE /api/personas/:id/characters/:characterId`
`200 { ok: true }`; `404 'persona not found'` or `'not linked'`.

### `GET /api/personas/:id/avatar`
`200 image/png` (cache 1 day); `404 { error: 'no avatar' }`.

### `PUT /api/personas/:id/avatar`
**Raw body** = PNG bytes (`Content-Type: image/png` — not multipart). Must
start with the PNG signature; ≤ 10 MB. Sets `has_avatar=1`, bumps `updated_at`.
`200 { ok: true }`; `400 'not a PNG file'`; `404`; `413`.

### `DELETE /api/personas/:id/avatar`
`200 { ok: true }`; `404`.

---

## 8. Persona groups — `server/src/api/personas.ts`

### `GET /api/persona-groups`
`200 PersonaGroupWithCount[]` sorted by name.

### `POST /api/persona-groups`
`{ name: string (trimmed 1..200), color: '#rrggbb' }` (color lower-cased).
`201 PersonaGroupWithCount` (`personaCount: 0`); `400`.

### `PUT /api/persona-groups/:id`
`{ name?, color? }` (≥ 1). `200 { id, name, color }` (raw row, **no**
`personaCount`); `400`; `404`.

### `DELETE /api/persona-groups/:id`
Personas in the group become ungrouped (`group_id → NULL`). `200 { ok: true }`; `404`.

---

## 9. Imports — `server/src/api/imports.ts`

### `GET /api/imports`
Import activity log, newest first.

| Param | Type | Notes |
| --- | --- | --- |
| `status` | `imported` \| `updated` \| `duplicate` \| `quarantined` \| `removed` \| `error` | Filters on `import_log.action`. |
| `kind` | `card` \| `lorebook` | |
| `page` | int ≥ 1 | |
| `limit` | int 1..200 | default 50 |

`200 Paginated<ImportLogRow>`.

### `GET /api/imports/status`
`200 ImportStatus` (per-kind batch progress + whether the watcher runs). If the
watcher is not wired (tests), both kinds are `{ active:false, total:0, processed:0, watching:false }`.

### `POST /api/imports/upload`
`multipart/form-data`, one or more fields named `file` (or `files`), each a
`.png`/`.json` card. ≤ 200 files per request; files > 20 MB get a per-file
error. Files are processed sequentially through the import queue.

`200 { results: ImportUploadResult[] }` — one per file, in order:
`imported` (new card; also reported for an in-place update), `duplicate`
(byte-identical file already in the library; `characterId` = existing),
`quarantined`, or `error` (`error` message: unsupported type, not a valid
card, too large, …). `400` not multipart / no files / too many; `503` importer not running.

### `POST /api/imports/rescan`
Triggers a full rescan of both watch folders. `202 { ok: true }`; `503`.

### `GET /api/imports/quarantine`
Optional `kind=card|lorebook`. `200 QuarantineRow[]` (from `import_files` with
`status='quarantined'`, newest first). `400` bad kind.

### `POST /api/imports/quarantine/:id/retry`
Re-imports the quarantined file with `force` (asynchronously, via the queue).
`202 { ok: true }`; `404` not a quarantined row; `410 'source file no longer exists'`; `503`.

---

## 10. Wire types (`shared/src/types.ts`)

```ts
type Spec = 'chara_card_v2' | 'chara_card_v3';
type LorebookOrigin = 'embedded' | 'standalone';

interface CharacterSummary {
  id: number; name: string; creator: string; tags: string[]; spec: Spec;
  hasAvatar: boolean; hasLorebook: boolean;
  textLength: number;              // prompt-relevant characters
  createdAt: string; updatedAt: string;  // SQLite UTC 'YYYY-MM-DD HH:MM:SS'
  snippet?: string;                // only for FTS results; \u0001…\u0002 marks matches
}
interface LorebookRef { id: number; name: string; origin: LorebookOrigin; entryCount: number }
interface CharacterPersonaRef { id: number; name: string; hasAvatar: boolean;
  group: { name: string; color: string } | null }
interface CharacterDetail extends Omit<CharacterSummary, 'snippet'> {
  description: string; personality: string; scenario: string; firstMes: string;
  mesExample: string; creatorNotes: string; systemPrompt: string;
  postHistoryInstructions: string; characterVersion: string; specVersion: string;
  alternateGreetings: string[]; lorebooks: LorebookRef[]; personas: CharacterPersonaRef[];
  extensions: Record<string, unknown>; originalFilename: string; originalExt: 'png' | 'json';
}

interface LorebookSummary {
  id: number; name: string; origin: LorebookOrigin;
  character: { id: number; name: string } | null;
  entryCount: number; textLength: number; createdAt: string; updatedAt: string;
  snippet?: string;
}
interface LorebookEntry {
  id: number; positionIdx: number; sourceUid: string | null;
  keys: string[]; secondaryKeys: string[]; content: string; comment: string;
  enabled: boolean; constant: boolean; selective: boolean;
  insertionOrder: number; insertPosition: string; caseSensitive: boolean | null;
  priority: number | null; probability: number | null;
}
interface LorebookDetail extends Omit<LorebookSummary, 'snippet'> {
  description: string; scanDepth: number | null; tokenBudget: number | null;
  recursiveScanning: boolean | null; entries: LorebookEntry[];
  extensions: Record<string, unknown>;
}

interface Paginated<T> { items: T[]; total: number; page: number; limit: number }

type ImportAction = 'imported' | 'updated' | 'duplicate' | 'quarantined' | 'removed' | 'error';
interface ImportLogRow { id: number; at: string; path: string; kind: 'card' | 'lorebook';
  action: ImportAction; detail: string | null;
  entityType: 'character' | 'lorebook' | null; entityId: number | null }
interface QuarantineRow { id: number; path: string; kind: 'card' | 'lorebook';
  error: string | null; lastProcessedAt: string }
interface ImportUploadResult { filename: string;
  outcome: 'imported' | 'duplicate' | 'quarantined' | 'error';
  characterId?: number; name?: string /* declared, never set */; error?: string }
interface KindProgress { active: boolean; total: number; processed: number; watching: boolean }
interface ImportStatus { card: KindProgress; lorebook: KindProgress }

interface Settings { watchCardsDir: string; watchLorebooksDir: string;
  scanCronCards: string; scanCronLorebooks: string; renderHtml: boolean;
  counts: { characters: number; lorebooks: number; quarantined: number } }
interface TagCount { name: string; count: number }

interface PersonaGroup { id: number; name: string; color: string /* #rrggbb */ }
interface PersonaGroupWithCount extends PersonaGroup { personaCount: number }
interface PersonaSummary { id: number; name: string; subtitle: string; hasAvatar: boolean;
  group: PersonaGroup | null; characterCount: number;
  descriptionSnippet: string; createdAt: string; updatedAt: string }
interface PersonaCharacterRef { id: number; name: string; hasAvatar: boolean }
interface PersonaDetail extends PersonaSummary { description: string; characters: PersonaCharacterRef[] }

interface ChatSummary { id: number; characterId: number; originalFilename: string;
  userName: string; characterName: string; createDate: string;
  messageCount: number; fileSize: number; createdAt: string }
interface ChatMessage { name: string; isUser: boolean; isSystem: boolean; sendDate: string;
  mes: string; swipes: string[]; swipeId: number; model: string | null }
interface ChatDetail extends ChatSummary { messages: ChatMessage[] }
```

---

## 11. Endpoint index

| Method | Path | § |
| --- | --- | --- |
| GET | `/healthz` | 1 |
| GET | `/api/characters` | 2 |
| GET / DELETE | `/api/characters/:id` | 2 |
| GET | `/api/characters/:id/raw` | 2 |
| GET | `/api/characters/:id/avatar` | 2 |
| GET | `/api/characters/:id/export` | 2 |
| GET / POST | `/api/characters/:id/chats` | 6 |
| GET | `/api/lorebooks` | 3 |
| GET / DELETE | `/api/lorebooks/:id` | 3 |
| GET | `/api/lorebooks/:id/export` | 3 |
| GET | `/api/tags` | 4 |
| POST | `/api/admin/reindex` | 4 |
| GET / PUT | `/api/settings` | 5 |
| GET / PATCH / DELETE | `/api/chats/:chatId` | 6 |
| GET | `/api/chats/:chatId/download` | 6 |
| GET / POST | `/api/personas` | 7 |
| GET / PUT / DELETE | `/api/personas/:id` | 7 |
| POST / DELETE | `/api/personas/:id/characters/:characterId` | 7 |
| GET / PUT / DELETE | `/api/personas/:id/avatar` | 7 |
| GET / POST | `/api/persona-groups` | 8 |
| PUT / DELETE | `/api/persona-groups/:id` | 8 |
| GET | `/api/imports` | 9 |
| GET | `/api/imports/status` | 9 |
| POST | `/api/imports/upload` | 9 |
| POST | `/api/imports/rescan` | 9 |
| GET | `/api/imports/quarantine` | 9 |
| POST | `/api/imports/quarantine/:id/retry` | 9 |
