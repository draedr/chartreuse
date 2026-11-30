# Frontend — Page Specifications

One section per route. Each lists: purpose, URL state, data dependencies,
layout, and interactions. Source files are in `web/src/pages/`.

---

## 1. Library — `/` (`LibraryPage.tsx`)

**Purpose**: browse, search and filter all characters.

### URL parameters → API parameters

| URL param | UI control | Sent to `GET /api/characters` |
| --- | --- | --- |
| `q` | Search bar ("Search all character fields…", 300 ms debounce) | `q` |
| `sort` | Sort select | `sort` (omitted = server default) |
| `tags` (csv) | "Filter by tag…" autocomplete → pills | `tags` |
| `exclude_tags` (csv) | Advanced → "Exclude tags" autocomplete → dashed "not:" pills | `exclude_tags` |
| `tags_mode` | Advanced → "all tags must correspond" / "any tag should correspond" | `tags_mode=any` only when any |
| `has_lorebook` | Advanced → must have / no filter / must not have lorebook | `has_lorebook` |
| `min_length`, `max_length` | Advanced → Card length min–max (commit on blur/Enter) | same |
| `fields` (csv) | Advanced → "search in" checkbox dropdown | `fields` |
| `creator` | Advanced → exact creator text (commit on blur/Enter) | **not forwarded** (see note) |
| `page` | Pagination | `page`; `limit` is always 24 |

> Note: the `creator` URL param is written by the Advanced filters input but
> the current code does not add it to the API query, so it has no effect on
> results.

Sort options: default (label "relevance" when `q` is set, else "recently
updated"), name, newest import (`created_at`), recently updated, card length.

### Data
- `['characters', qs]` → `Paginated<CharacterSummary>`.
- `['tags']` → `TagCount[]` for both tag autocompletes (tags already used in
  either list are hidden; suggestions show counts; max 8; Enter picks the first).

### Layout
1. Header row: title, search bar, sort select, include-tag autocomplete, grid/list toggle.
2. Active tag pills (removable); "(all must match / any matches)" hint when > 1 include tag.
3. Collapsible **Advanced filters** (`<details>`, closed by default).
4. Results:
   - **Grid** (2–5 columns): `CardTile` — 2:3 avatar (hover zoom) or monogram,
     book-icon badge if `hasLorebook`, name, "by creator · N chars" (`1.2k` format),
     2-line snippet when searching, up to 3 tags + "+N".
   - **List**: `CardRow` — small avatar, name, creator · length · "has lorebook",
     1-line snippet, up to 4 tags (hidden on small screens).
5. Pagination ("Page X of Y · N total").

States: first load → `CardGridSkeleton` in the current view mode; refetches
keep the previous results (dimmed); error → "Could not load the library";
empty → "No characters found" with a hint to drop cards or adjust filters.

---

## 2. Character detail — `/characters/:id` (`CharacterDetailPage.tsx`)

**Purpose**: read every field of one card and act on it.

### Data
- `['character', id]` → `CharacterDetail`.
- `['character-chats', id]` → chat list (for the tab label count).
- `['character-raw', id]` → lazily when "Raw JSON" is opened.
- `useRenderHtml()` → server `renderHtml` setting.

### Layout (two columns on ≥ md: 280 px sidebar + content)

**Sidebar**
1. Avatar (full card image) or monogram.
2. Info panel: name, "by creator", badges (V2/V3, `v<characterVersion>`), tags,
   "imported <createdAt>", "source: <originalFilename>".
   - **Export** → `<a href=/api/characters/:id/export>` (downloads original).
   - **Raw JSON** → `JsonModal` with the raw payload.
   - **Delete** → confirm ("…The original file in the watch folder is not
     touched.") → `DELETE` → navigate to `/`.
3. **Lorebooks** panel (only if any): links to `/lorebooks/:lbid` with entry counts.
4. **Personas** panel: connected personas (avatar/monogram, name, group color
   dot) linking to `/personas/:pid`; "No personas connected." when empty;
   **Link persona** → `PersonaLinkModal`.

**Content** — `Segmented` tabs **Card** / **Chats (n)**:

*Card tab*
- `FieldSection` for, in order: Creator Notes, Description, Personality,
  Scenario, First Message, Example Messages, System Prompt, Post-History
  Instructions. Each is a `<details>` (open unless empty; empty shows
  "(empty)"), with a copy icon button (copies raw text, toast "<Field> copied").
  Body: `RichText` with `markdown={false}` — plain text with preserved
  whitespace when HTML rendering is off; markdown + raw HTML when on.
- `GreetingsSection` — alternate greetings with ← `i / n` → pager, same rendering.
- **Extensions** — collapsed `<details>` with pretty-printed JSON ("(empty)" if `{}`).

*Chats tab* — `ChatsSection`
- Header with **Upload .jsonl** (hidden file input accepting
  `.jsonl,application/jsonl,application/x-ndjson`; shows "Uploading…").
- Error banner for failed upload/rename (server message).
- List of chats: filename (link to the viewer), "N messages · size · createDate";
  **Rename** (`prompt`, PATCH), **Download** (link), **Delete** (confirm).
- Empty: "No chats yet. Upload a SillyTavern .jsonl backup to view it here."

Mutations report through `toast()` (chat uploaded / deleted, character removed).

States: loading → `CharacterDetailSkeleton` (chat list → `RowsSkeleton`);
error/404 → "Character not found".

---

## 3. Chat viewer — `/characters/:id/chats/:chatId` (`ChatViewPage.tsx`)

**Data**: `['chat', chatId]` → `ChatDetail`; `useRenderHtml()`.

**Layout**
- "← Back to character", title = `originalFilename`, subline
  "persona: <userName> · N messages · <createDate>" (parts omitted when empty),
  **Download .jsonl** button.
- Message list (`MessageBubble` per message):
  - User messages right-aligned in a primary-container bubble; others
    left-aligned in a surface-container bubble (corner nearest the speaker
    tightened).
  - Header: sender name (fallback "You" / "Character"), model (mono), send date.
  - Body: `RichText` (markdown always; raw HTML only if the setting is on);
    "(empty message)" placeholder.
  - Swipes: when `swipes.length > 1`, ← `i / n` → controls; starts at
    `min(swipeId, swipes.length-1)`; shows `swipes[i]` (fallback `mes`).
- System messages (`isSystem`) are rendered like character messages.

States: loading → `ChatViewSkeleton`; error → "Chat not found".

---

## 4. Lorebooks — `/lorebooks` (`LorebooksPage.tsx`)

| URL param | UI | API |
| --- | --- | --- |
| `q` | Search ("Search names, entry keys, content…") | `q` |
| `origin` | select: all / standalone / embedded | `origin` |
| `sort` | select: default (relevance if `q`, else name), name (only listed when `q`), newest import, recently updated, entry count, total length | `sort` |
| `page` | Pagination | `page`; `limit` 30 |

**Views** (default list, persisted): `LorebookRow` — name, origin badge
(accent for standalone), entry count, length, "from <character>" link
(embedded), "updated <date>", 2-line snippet; `LorebookTile` — same in a card.
Character links stop propagation so they navigate to the character, not the lorebook.

States: loading; error; empty → "No lorebooks found" with hint.

---

## 5. Lorebook detail — `/lorebooks/:id` (`LorebookDetailPage.tsx`)

**Data**: `['lorebook', id]` → `LorebookDetail`.

**Layout**
- "← Back to lorebooks".
- Header card: name, origin badge, "character: <name>" link (embedded),
  **Export** (link), **Delete** (standalone only; confirm → `DELETE` →
  `/lorebooks`), description, meta line (entry count, scan depth, token budget,
  recursive scanning on/off — each only when non-null).
- **Quick filter** input — client-side, case-insensitive substring over entry
  content, comment, primary and secondary keys (no server call).
- Entries (`EntryRow`): `#n`, primary keys as `TagChip`s, secondary keys as
  dashed chips, right-aligned badges (disabled, constant, selective,
  insert position with `_` → space), italic comment, content (whitespace
  preserved; > 180 chars is clamped to 3 lines until clicked), footer: order,
  probability %, priority, uid (when set).
- No matches → "No entries match the filter".

---

## 6. Personas — `/personas` (`PersonasPage.tsx`)

| URL param | UI | Effect |
| --- | --- | --- |
| `q` | Search ("Search persona names and descriptions…") | API `q` |
| `sort` | select: name (default), created, updated | API `sort` |
| `show` | Segmented: groups & personas (default) / only personas / only groups | client-side |
| `group_id` | set by clicking a group folder | API `group_id`; shows "Inside group: <chip> ← all personas" |
| `page` | Pagination | API `page`; `limit` 24 |

**Data**: `['personas', qs]` (disabled when `show=groups`), `['persona-groups']`.

**Layout**
- Header row: title, search, sort, show-mode segmented control, **Manage
  groups** (opens `GroupManagerModal`), **New persona** (→ `/personas/new`).
- **Group folders** (`GroupFolderTile`) are shown when `show ≠ personas` and
  there is no search and no group selected: square tile tinted with the group
  color (`color + '22'` alpha), folder icon, name, "N personas" chip. Click →
  `group_id`. Separated from personas by a rule in "both" mode. "No groups
  yet" empty state in groups-only mode.
- **Persona tiles** (`PersonaTile`): square avatar/monogram, name, subtitle —
  or, if no subtitle, the description snippet with markdown stripped — group
  chip, "N characters". Click → `/personas/:id`.
- Empty: "No personas yet" (hint to create) or "No personas in this group".

**`GroupManagerModal`**
- Lists groups as editable rows (`GroupRow`): color picker, name input,
  persona count, **Save** (enabled when changed and name non-empty), **Delete**
  (confirm: personas keep working, just ungrouped).
- Footer: color picker (default `#d97757`), "New group name…" input (Enter or
  **Add**).

---

## 7. Persona editor — `/personas/new`, `/personas/:id` (`PersonaEditorPage.tsx`)

Create mode when there is no `:id`; edit mode loads `['persona', id]`
(`PersonaEditorSkeleton` while loading, "Persona not found" on error). The inner `PersonaForm` is keyed by id so
navigating between personas remounts it with fresh state.

**Form state** (local until Save): name, subtitle, description (markdown),
groupId, connected characters (`{id, name}[]`), pending avatar file + object-URL preview.

**Layout**
- Sidebar: avatar preview (pending file → existing avatar → monogram of the
  current name); "Choose avatar PNG…" (accept `image/png`; note "Uploaded when
  you save."); **Group** select (No group / groups / "+ New group…" which
  reveals an inline color + name + **Add** form that creates the group and
  selects it); **Create persona** / **Save** (disabled without a name);
  **Delete** (edit mode, confirm → `/personas`).
- Main: name field, subtitle field, `MarkdownEditor` for the
  description (opens on **Preview** for existing personas with a description,
  else **Write**), **Connected characters** panel: `CharacterSuggest`
  (debounced 250 ms name search, `fields=name`, 8 results excluding already
  connected, Enter picks first) and removable pills.

**Save flow**
1. Body `{ name: trim, subtitle: trim, description, groupId, characterIds }`.
2. `PUT /api/personas/:id` (edit) or `POST /api/personas` (create).
3. If an avatar file was chosen: `PUT /api/personas/:id/avatar` with the file.
4. Invalidate `personas`, `['persona', id]`, `persona-groups`.
5. Edit → toast "Persona saved"; create → `navigate('/personas/:newId', { replace: true })`.
Errors → toast "Save failed: …". The avatar cannot be removed from the UI (the
`DELETE …/avatar` endpoint exists in the client but is unused).

---

## 8. Imports — `/imports` (`ImportsPage.tsx`)

| URL param | UI |
| --- | --- |
| `kind` | Segmented: Both (default, no param) / Character cards (`card`) / Lorebooks (`lorebook`) |

**Data & polling**
- `['import-status']` every 1 s while any batch is active, else 2 s.
- `['imports', kind]` (`limit=100`) every 1.5 s while importing, else 5 s.
- `['quarantine', kind]` every 5 s.

**Layout**
- Header: title, kind filter, **Rescan now** (POST, shows "Rescanning…", toast
  "Rescan started").
- Progress cards (`ProgressCard`) for the selected kind(s): when active,
  "importing p / t", a wavy `LinearProgress` and "found t file(s) — watching is paused
  until the batch finishes"; when idle, "watching for new files" or "watcher
  paused" + "last batch: t file(s)".
- **Quarantine** section (only if non-empty): file basename (full path in
  tooltip), kind badge, error (truncated, tooltip), **Retry**.
- **Activity log** table (`ImportLogSkeleton` on first load; previous rows kept
  while polling): time (`formatDate`), kind (icon + card / lorebook), action badge
  (accent for imported/updated), file basename, detail — linked to
  `/characters/:id` or `/lorebooks/:id` when the row has an entity.
- Empty: "Nothing imported yet".

---

## 9. Settings — `/settings` (`SettingsPage.tsx`)

**Data**: `['settings']` (`SettingsSkeleton` while loading); theme prefs from
`useAppTheme()`.

**Sections**
1. **Appearance** (per browser, rendered immediately, independent of the
   settings query):
   - **Mode**: segmented Light / Dark / System.
   - **Color**: seed swatches (`SEED_PRESETS`, each an `m3e-theme-icon`
     previewing the generated palette) plus a custom color picker; the
     current hex is shown.
   - **Palette style** select: tonal spot (default), vibrant, expressive,
     fidelity, content, neutral.
   - **Contrast** select: standard / medium / high.
   - **Reset to default**.
2. Stats: characters, lorebooks, quarantined (counts, primary-container tiles).
3. **Watch folders**: cards folder, lorebooks folder, and cron schedules for
   cards and lorebooks (mono fields); note that in Docker these are container
   paths. **Save & restart watchers** sends all four → toast "Saved —
   watchers restarted" or "Failed: …"; invalidates `settings`.
4. **Content rendering**: `m3e-switch` → `PUT { renderHtml }` immediately;
   explains the risk of untrusted HTML.
5. **Search index**: **Rebuild index** → `POST /api/admin/reindex` → toast
   "Search index rebuilt".

---

## 10. Global: Import dialog (app bar button)

See [components.md §ImportModal](components.md#importmodaltsx). Available on every page.
