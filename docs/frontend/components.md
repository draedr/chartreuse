# Frontend — Shared Components & Hooks

Reusable building blocks in `web/src/components/`. Page-private components
are described in [pages.md](pages.md).

---

## `ui.tsx` — primitives

| Export | Props | Behavior |
| --- | --- | --- |
| `Snippet` | `text`, `className?` | Renders an FTS snippet: segments between `\u0001` and `\u0002` become `<mark class="snippet-mark">`; the rest is plain text in `text-ink-muted`. No HTML parsing. |
| `TagChip` | `tag`, `active?`, `onClick?` | Rounded pill; a `<button>` when clickable, else `<span>`. `active` = solid accent. |
| `Badge` | `children`, `tone?: 'neutral' \| 'accent'` | Small uppercase pill (spec, origin, flags, import actions). |
| `Spinner` | `className?` | Animated SVG, `role="status"`, `aria-label="Loading"`. |
| `LoadingState` | `className?` | Centered spinner with vertical padding — page/section loading. |
| `EmptyState` | `title`, `hint?` | Card with display-font title and muted hint — empty and error states. |
| `Pagination` | `page`, `total`, `limit`, `onPage(p)` | "← Prev · Page X of Y · N total · Next →"; renders nothing when ≤ 1 page. |
| `SearchBar` | `value`, `onChange(v)`, `placeholder?`, `autoFocus?` | `type="search"` input with local state; pushes upstream after **300 ms** of no typing; resyncs when `value` changes externally. |
| `Monogram` | `name`, `className?` | Accent-soft box with the first letter of `name` (uppercase, `?` if empty) — avatar fallback. Size the letter via `[&>span]:text-*`. |
| `contrastText(hex)` | `#rrggbb` → `'#1a1a18' \| '#ffffff'` | WCAG relative luminance; dark text when luminance > 0.45. |
| `GroupChip` | `name`, `color`, `dot?`, `onClick?`, `active?` | Persona-group chip with inline background color + `contrastText` text; `dot` = 10 px color dot with `title`. |
| `ViewMode` | type `'grid' \| 'list'` | |
| `useViewMode(storageKey, fallback)` | → `[mode, setMode]` | View mode persisted in `localStorage[storageKey]`. |
| `ViewToggle` | `mode`, `onChange` | Two-button ▦ / ☰ group. |
| `useTheme()` | → `[dark, toggle]` | Reads `.dark` on `<html>`; toggle flips the class and writes `localStorage['chartreuse-theme']`. Each caller has its own state (header and Settings each hold one). |

---

## `filters.tsx` — filter controls

| Export | Props | Behavior |
| --- | --- | --- |
| `TagSuggest` | `options: TagCount[]`, `taken: string[]`, `onAdd(tag)`, `placeholder` | Autocomplete. Filters options by case-insensitive substring, hides `taken`, max 8, shows counts. Enter adds the first match; Esc closes; outside mousedown closes; picking clears the input. Only existing tags can be added. |
| `RemovablePill` | `tag`, `excluded?`, `onRemove` | Pill with × button; `excluded` = dashed danger style with "not:" prefix. Also used for connected characters in the persona editor. |
| `Segmented<T>` | `options: {value,label}[]`, `value`, `onChange` | Generic segmented control (tabs, modes, tri-state filters). |
| `FieldsDropdown` | `allFields`, `selected`, `onChange` | "search in: all fields ▾" / "search in: N field(s) ▾" button opening a checkbox list (underscores shown as spaces) + "reset (search all fields)". Empty selection = all fields. |
| `CommitNumberInput` | `value`, `onCommit`, `placeholder` | Number input (min 0) that commits on blur or Enter; empty → `''`, otherwise `max(0, Number(x) \|\| 0)`; avoids refetch per keystroke. |

---

## `RichText.tsx` — untrusted text rendering

```ts
useRenderHtml(): boolean
// reads ['settings'] (staleTime 60 s); returns settings.renderHtml ?? false
// → false until settings load, so HTML is never rendered before opt-in.

<RichText text allowHtml markdown={true} className? />
```

| `allowHtml` | `markdown` | Output |
| --- | --- | --- |
| false | false | `<div class="whitespace-pre-wrap">` plain text |
| false | true | `react-markdown` (embedded HTML shown as text) inside `.markdown-preview` |
| true | any | `react-markdown` + `rehype-raw` (raw HTML rendered, **unsanitized**) |

Usage: card fields and alternate greetings pass `markdown={false}` (so they are
plain text unless HTML rendering is on); chat messages use the default
`markdown={true}`.

---

## `MarkdownEditor.tsx`

```ts
<MarkdownEditor value onChange defaultTab?: 'write' | 'preview' />
```

- `Segmented` Write / Preview tabs; fixed height 28 rem.
- **Write**: a transparent `<textarea>` layered over an `aria-hidden` `<pre>`
  that shows syntax-highlighted text. Both layers share identical metric
  classes (`METRICS`: pre-wrap, break-words, p-3, mono text-sm, leading-relaxed)
  and scroll is synced from textarea → pre, so the colored text stays aligned
  with the caret. A trailing `\n` keeps heights equal.
- `highlightMarkdown()` is a **lossless** line tokenizer (every input
  character emitted once, color-only styles): fenced code blocks, headings,
  blockquotes, list markers, and inline code / bold / italic / links.
- **Preview**: `react-markdown` **without** `rehype-raw` (HTML never rendered);
  "Nothing to preview." when blank.
- Used by the persona editor for descriptions.

---

## `JsonModal.tsx`

```ts
<JsonModal title data loading? error? onClose />
```

Near-fullscreen modal showing `JSON.stringify(data, null, 2)` tokenized into
colored spans (keys accent, strings green, numbers sky, booleans/null purple,
punctuation muted). Header has **copy** (clipboard, "copied ✓") and close.
Esc / backdrop closes; body scroll locked. Shows "Loading…" / "Could not load: …".
Used for the character "Raw JSON" view.

---

## `ImportModal.tsx`

Opened from the header **Import** button; available on every page.

- Drop zone (button) — drag-over highlight; click opens a hidden multi-file
  input (`.png,.json,image/png,application/json`).
- Only files ending in `.png`/`.json` are accepted; duplicates by
  `name:size` are ignored. Selected list with per-file remove and "clear".
- **Import (n)** → `api.importCards(files)` (`POST /api/imports/upload`, one
  multipart `file` field per file). While pending: "Importing…".
- Results: summary "X imported · Y skipped · Z failed" and per-file rows with
  outcome label/colour — Imported (green, filename links to the character and
  closes the modal), "Skipped (already in library)", Quarantined (amber),
  Failed (red; error in tooltip).
- On any `imported` result, invalidates `characters` and `tags`.
- Esc / backdrop / Close dismiss it; body scroll locked.

---

## `PersonaLinkModal.tsx`

```ts
<PersonaLinkModal characterId characterName linkedIds onClose />
```

- Lists up to 100 personas (`['personas','link-modal', q]`), with a search bar
  (autofocus).
- Each row: avatar/monogram, name, group dot, and **Connect** (`POST
  /api/personas/:pid/characters/:cid`) or **Disconnect** (`DELETE …`).
- On success invalidates `['character', characterId]` and `personas`;
  `linkedIds` comes from the refetched character detail.
- Empty: "No personas match the search" / "No personas yet — create one on the
  Personas page".
- Writes always go through persona-side endpoints (connections are owned by personas).

---

## Modal pattern (shared by all modals)

```tsx
useEffect(() => {
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
  document.addEventListener('keydown', onKey);
  document.body.style.overflow = 'hidden';
  return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
}, [onClose]);

<div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="…">
  <div className="absolute inset-0 bg-ink/50" onClick={onClose} />   {/* backdrop */}
  <div className="…panel…">…</div>
</div>
```

`GroupManagerModal` (in `PersonasPage.tsx`) follows the same structure but
closes only via backdrop or ×. There is no focus trap in any modal.
