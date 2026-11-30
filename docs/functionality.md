# Chartreuse — Functional Specification

This page describes **what Chartreuse does** from the user's point of view:
the entities it manages, every feature, the workflows that tie them together,
and the business rules that govern them. Implementation details live in the
backend and frontend pages.

---

## 1. Purpose and scope

Chartreuse is a personal archive for SillyTavern role-play assets. Its goals:

1. **Collect** character cards and lorebooks from many sources into one place,
   automatically, by watching folders.
2. **Preserve** every original file byte-for-byte so it can be exported again
   exactly as it was imported.
3. **Find** content fast: full-text search over every text field, plus tag,
   creator, length and lorebook filters.
4. **Organize** user-authored personas and link them to characters.
5. **Archive** chat backups next to the character they belong to and read them
   in a chat-like viewer.

Non-goals (current version):

- No editing of character cards or lorebooks (they are read-only archives).
- No multi-user support, accounts, or authentication.
- No chat generation / LLM integration — it is a library, not a front-end.
- No sync back to SillyTavern (export is a manual download).

---

## 2. Entities

| Entity | Origin | Editable in app? | Notes |
| --- | --- | --- | --- |
| **Character** | Imported from a card file (`.png` with embedded metadata, or `.json`). | No (delete only). | Has tags, alternate greetings, optional embedded lorebook, optional avatar (the card PNG itself). |
| **Lorebook** | Either *embedded* (inside a card) or *standalone* (own `.json` file). | No (standalone: delete only; embedded: not deletable on its own). | Has ordered entries with primary/secondary keys. |
| **Lorebook entry** | Part of a lorebook. | No. | Content, comment, keys, flags (enabled, constant, selective), insertion order/position, probability, priority. |
| **Tag** | Derived from card `tags`. | No. | Case-insensitive unique names; counted per character. |
| **Persona** | Created by the user in the UI (or by the persona import script). | Yes (full CRUD). | Name, subtitle, markdown description, optional PNG avatar, optional group, links to characters. |
| **Persona group** | Created by the user. | Yes (full CRUD). | Name + `#rrggbb` color. Deleting a group ungroups its personas. |
| **Chat** | Uploaded `.jsonl` SillyTavern chat backup, attached to one character. | Rename + delete. | Stored byte-for-byte; parsed on view. |
| **Import record / log** | Produced by the importer. | No. | Tracks every processed file and every import action. |
| **Settings** | Seeded from environment on first boot. | Yes (Settings page). | Watch folders, per-folder cron scan schedules, HTML-rendering toggle. |

---

## 3. Features

### 3.1 Importing character cards and lorebooks

**Sources**

- **Watch folders** — two folders, one for cards (`.png`, `.json`) and one for
  lorebooks (`.json`). Sub-folders are scanned up to 3 levels deep. Hidden files
  (names starting with `.`) are ignored.
- **UI upload** — the header's **Import** button opens a modal that accepts
  `.png` / `.json` card files by drag-and-drop or file picker (cards only, not
  lorebooks). Uploaded files are written into the cards watch folder and
  imported immediately.
- **CLI** — `npm run import -- <file> [card|lorebook]` imports one file directly
  into the database without the watcher.

**Supported formats**

- Character Card **V2** PNG (`tEXt` chunk `chara`, base64 JSON).
- Character Card **V3** PNG (`tEXt` chunk `ccv3`; preferred over `chara` when both exist).
- JSON cards: wrapped V2/V3 (`{spec, spec_version, data:{…}}`) or bare V1-style
  (`{name, description, …}` at top level — recorded as V2).
- Standalone world-info JSON with entries as a keyed object
  (SillyTavern format: `key`, `keysecondary`, `disable`, numeric `position`) or
  as an array (character_book format: `keys`, `secondary_keys`, `enabled`).
- Embedded `data.character_book` inside any card — extracted as its own
  lorebook linked to the character.

**Business rules**

| Rule | Behavior |
| --- | --- |
| Unchanged file | A file whose bytes are identical to the last time that path was processed is **skipped** silently (not logged). |
| Duplicate content | A *watched* file whose extracted card/lorebook payload already exists in the library is logged as **duplicate**; no new entity is created. Payload identity ignores JSON key order, so the same card as `.png` and `.json` dedupes. |
| Edited in place | When a previously imported watched file changes and the new payload is not a duplicate, the existing entity is **updated** (same id), not re-created. |
| UI upload dedup | Uploads dedupe on the **whole file bytes**, not the payload: a byte-identical file is reported "Skipped (already in library)"; a different file carrying the same card becomes a **separate** character. |
| Malformed file | Files that cannot be parsed are **quarantined** (copied to `DATA_DIR/quarantine`, logged with the error) instead of crashing the importer. They are not retried automatically unless their bytes change. |
| Slow copies | If a watched file fails to parse but was modified less than 5 s ago, the importer waits 5 s and tries again before quarantining (protects against half-copied files). |
| File removed from watch folder | The import record is marked *deleted* and a **removed** log entry is written. The library entity is **kept** — the watch folder is an inbox, the library is the source of truth. |
| Tolerant parsing | Common spec violations (numbers as strings, nulls, missing fields, duplicate/blank tags) are coerced rather than rejected. A card MUST have a non-empty `name`; a lorebook MUST have an `entries` array or object. |
| Upload limits | Max 200 files per upload request, 20 MB per card file. |

**Batching and progress**

When new files appear in a watch folder, they are grouped into a **batch per
kind** (cards vs lorebooks). While a batch runs, that kind's watcher is paused
and the Imports page shows a progress bar (`processed / total`). The other
kind's watcher keeps working independently. Full folder scans also run on
**cron schedules** (default `*/5 * * * *` per folder, configurable in
Settings), on startup, and on demand ("Rescan now").

### 3.2 Character library (browse & search)

- Grid view (portrait tiles with avatar) or list view (compact rows); the
  choice is remembered per browser.
- **Full-text search** over name, creator, tags, description, personality,
  scenario, first message, example messages, alternate greetings, creator notes,
  system prompt, post-history instructions.
  - Bare words are **prefix** matches (`drag` matches "dragon"); all words must
    match (AND).
  - `"quoted phrases"` match exactly.
  - Operators/special characters are neutralized — any input is safe.
  - Search scope can be limited to a subset of fields ("search in: N fields").
  - Results show a highlighted snippet of the matching text.
- **Filters**: include tags (all-must-match or any-matches), exclude tags,
  exact creator (case-insensitive), has / has-not lorebook, card length range
  (min/max characters). The API also supports a spec (V2/V3) filter that the UI
  does not expose. *(Known bug: the UI's creator field is not sent to the API
  yet — see frontend/overview.md §10.)*
- **Sort**: relevance (default when searching), recently updated (default when
  browsing), name, newest import, card length.
- 24 results per page with pagination.
- All filter state lives in the URL, so searches can be bookmarked/shared.

**Card length** = total characters of all prompt-relevant fields (description,
personality, scenario, first message, example messages, system prompt,
post-history instructions, all alternate greetings). Creator notes are
excluded.

### 3.3 Character detail

- Avatar (from the card PNG; monogram letter if JSON-only), name, creator,
  spec badge (V2/V3), character version, tags, import date, source filename.
- Every card field shown as a foldable section with a **copy** button; empty
  fields start folded. Creator notes appear first.
- Alternate greetings with ← / → pager.
- Extensions JSON (collapsed).
- **Export** — downloads the original file, byte-identical to what was imported.
- **Raw JSON** — modal with the parsed card payload, syntax-highlighted, with copy.
- **Delete** — removes the character from the library (with confirmation),
  including its embedded lorebook, chats and persona links. The file in the
  watch folder is **not** touched, and because its import record remains, it
  will not be re-imported unless its bytes change.
- **Lorebooks** panel linking to the character's embedded lorebook(s).
- **Personas** panel: connected personas, plus "Link persona" modal to connect /
  disconnect personas from this side.
- **Chats** tab (see 3.6).

### 3.4 Lorebooks

- List (default) or grid view; search over name, description, entry keys,
  entry content, entry comments (same query syntax as characters).
- Filter by origin (standalone / embedded); sort by relevance, name, newest
  import, recently updated, entry count, total length (sum of entry content).
- 30 per page.
- Detail page: header with origin badge, owning character link (embedded),
  scan depth / token budget / recursive scanning when set, **Export**, and
  **Delete** (standalone only — embedded books belong to their character).
- Entries listed in order with primary keys (solid chips), secondary keys
  (dashed chips), flags (disabled, constant, selective, insert position),
  comment, content (click to expand long entries), order, probability,
  priority, source uid. A quick client-side filter narrows the loaded entries.
- **Export**: standalone books download their original file; embedded books
  (which have no file of their own) are converted to standard SillyTavern
  world-info JSON.

### 3.5 Personas

- Personas are the user's own player characters ("who I am in the chat").
- List page: grid of persona tiles (avatar, name, subtitle — or a description
  excerpt if no subtitle —, group chip, number of connected characters) and
  **group folders** (colored folder tiles; click to view a group's personas).
  View mode toggle: groups & personas / only personas / only groups.
- Search (substring over name and description), sort by name / created /
  updated, 24 per page.
- **Manage groups** modal: create, rename, recolor, delete groups.
- Editor (create & edit): name (required), subtitle, markdown description with
  a syntax-highlighted Write tab and a rendered Preview tab, PNG avatar upload
  (applied on save), group selector (with inline "+ New group…"), and a
  "Connected characters" picker (search by character name, removable pills).
- Delete a persona (with confirmation) — removes its avatar and links.
- Duplicate persona names are allowed.
- Persona ↔ character connections are **owned by the persona**; the
  character page shows them read-only and its link modal writes through the
  persona endpoints.

### 3.6 Chats

- From a character's **Chats** tab, upload a SillyTavern chat backup
  (`.jsonl`, max 50 MB). The file is validated (every non-blank line must be a
  JSON object; at least one message) and stored byte-for-byte.
- The list shows filename, message count, file size, and the chat's own
  creation date; actions: **Rename** (changes the display/download filename),
  **Download** (original bytes), **Delete**.
- **Chat viewer**: messages as bubbles (user right, character left) with
  sender name, model name (when recorded), send date, and swipe navigation for
  messages with alternative generations (starting at the swipe that was active
  in SillyTavern).
- Chats are deleted automatically when their character is deleted.

### 3.7 Content rendering (safety)

- Card fields and chat messages may contain markdown and arbitrary HTML.
- A global **Content rendering** switch (Settings) controls this; it is **off
  by default**:
  - Off → card fields show raw text (whitespace preserved); chat messages
    render markdown but show HTML tags literally.
  - On → card fields and chat messages render markdown **and** embedded raw HTML.
- Persona description previews always render markdown only (never raw HTML).
- Until settings have loaded, the UI treats the switch as off.

### 3.8 Imports page

- Per-kind progress cards ("watching for new files", "importing N / M",
  "watcher paused", last batch size).
- **Quarantine** list with file name, kind, error message, and a **Retry**
  button (forces a re-import of the same bytes; fails with an error if the file
  no longer exists).
- **Activity log**: last 100 actions (time, kind, action badge, file, detail);
  details link to the created/updated character or lorebook.
- Kind filter (Both / Character cards / Lorebooks), stored in the URL.
- **Rescan now** button. Data auto-refreshes (every 1–5 s depending on activity).

### 3.9 Settings page

- Counters: characters, lorebooks, quarantined files.
- Watch folders (cards, lorebooks) and per-folder **cron scan schedules**
  (default `*/5 * * * *` = every 5 minutes; standard 5-field cron syntax,
  validated on save). Saving restarts the watchers live and triggers a
  rescan. Folders are created if missing. In Docker these are *container* paths.
- Appearance (Material 3 dynamic color, stored per browser):
  - Mode: Light / Dark / System. The header icon button also toggles
    light/dark. The default is System (follow the OS).
  - Theme color: preset swatches or any custom color; every surface and accent
    is generated from it.
  - Palette style (tonal spot, vibrant, expressive, fidelity, content,
    neutral) and contrast level (standard / medium / high).
  - Reset to default.
- Content rendering toggle (see 3.7).
- **Rebuild index** — rebuilds the full-text search index from the database.

### 3.10 Persona import from SillyTavern (script)

`node scripts/import-st-personas.mjs <ST user folder> <Chartreuse URL> [--force]`
reads `settings.json` (personas + descriptions, top-level or under
`power_user`) and the `User Avatars` folder, then creates personas through the
running app's API and uploads their PNG avatars. Personas whose name already
exists (case-insensitive) are skipped unless `--force` is given.

---

## 4. End-to-end workflows

1. **First run** — `docker compose up --build`; open the UI; drop cards into
   `./watch/cards` and lorebooks into `./watch/lorebooks`; watch progress on
   the Imports page; browse in Library / Lorebooks.
2. **Add a single card from the browser** — header **Import** → drop files →
   **Import (n)** → per-file results; click an imported filename to open it.
3. **Find a character** — Library → type in search → refine with tags /
   advanced filters → open → copy a field or **Export** the original.
4. **Fix a broken card** — Imports → Quarantine shows the error → fix the file
   in the watch folder (changing its bytes re-imports it automatically) or
   press **Retry**.
5. **Build a persona** — Personas → New persona → name, description, avatar,
   group, connected characters → Create; it then appears on each connected
   character's page.
6. **Archive a chat** — Character → Chats tab → Upload .jsonl → open to read;
   download later to restore into SillyTavern.

---

## 5. Limits and constants (user-visible)

| Item | Value |
| --- | --- |
| Card upload size | 20 MB per file |
| Files per upload request | 200 |
| Chat upload size | 50 MB |
| Persona avatar size | 10 MB, PNG only |
| Persona name / subtitle | 1–500 / 0–500 characters |
| Persona description | up to 500 000 characters |
| Characters linked per persona write | up to 500 |
| Group name | 1–200 characters; color `#rrggbb` |
| Watch-folder depth | 3 sub-folder levels |
| Scan schedules | cron expressions (default `*/5 * * * *`, one per folder) |
| Page sizes | Library 24, Lorebooks 30, Personas 24, Imports log 100 |
| API page size cap | 100 (imports log: 200) |
