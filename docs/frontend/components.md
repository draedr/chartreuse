# Frontend — Shared Components & Hooks

Reusable building blocks in `web/src/components/` and `web/src/theme/`.
Page-private components are described in [pages.md](pages.md).

---

## `m3.tsx` — Material 3 (m3e) wrappers

Thin React wrappers around the m3e web components (`@m3e/react/*`). Pages use
these rather than m3e elements directly, so prop and event quirks are handled
in one place. All React-generated ids pass through `useSafeId()`, which strips
the `:` from `useId()` because m3e passes ids to `querySelector`.

| Export | Props | Behavior |
| --- | --- | --- |
| `Icon` | `name`, `filled?`, `className?` | `m3e-icon`. The name must be registered in `icons.ts`. Size via `[--m3e-icon-size:…]`. |
| `Button` | `children`, `variant?: 'elevated'\|'filled'\|'tonal'\|'outlined'\|'text'`, `size?: 'extra-small'\|'small'\|'medium'`, `icon?`, `onClick?`, `disabled?`, `href?`, `download?`, `type?`, `title?`, `className?` | `m3e-button`; `href` renders a link button (downloads/external). |
| `LinkButton` | `to` + `Button` props | In-app navigation through `useNavigate()`. |
| `IconButton` | `icon`, `label`, `onClick?`, `variant?`, `selected?`, `disabled?`, `href?`, `className?` | `m3e-icon-button`, with `label` as the aria-label and an `m3e-tooltip`. |
| `Select` | `label`, `value`, `options: {value,label}[]`, `onChange(v)`, `className?` | Outlined `m3e-form-field` + `m3e-select`. Options whose value is `''` are mapped to a sentinel internally, because m3e treats an empty value as "nothing selected". |
| `TextField` | `value`, `onChange(v)`, `label?`, `placeholder?`, `type?`, `prefixIcon?`, `hint?`, `mono?`, `dense?`, `onEnter?`, `onBlur?`, `autoFocus?`, `min?`, `className?`, `inputClassName?` | Outlined form field wrapping a native `<input>`, which keeps native validation and IME. |
| `Switch` | `checked`, `onChange(checked)`, `label`, `disabled?` | `m3e-switch`; `label` is the aria-label. |
| `Segmented<T>` | `options: {value, label?, icon?, title?}[]`, `value`, `onChange`, `label?` | Single-select `m3e-segmented-button`. When any option has an icon, the selection checkmark is hidden so the icon stays visible. |
| `Dialog` | `header`, `children`, `actions?`, `onClose`, `wide?`, `disableClose?` | `m3e-dialog`, open while mounted. Esc, the backdrop and the close button fire `closed`, which calls `onClose`. Provides focus trap and scroll lock. |
| `Skeleton` | `children?`, `shape?`, `className?` | `m3e-skeleton` shimmer. |
| `LoadingIndicator` | `className?` | M3 Expressive loading indicator (morphing shapes). |
| `LinearProgress` | `value?` (0–100), `className?` | Wavy linear progress; indeterminate when `value` is omitted. |
| `toast(message)` | — | Opens an `M3eSnackbar` (dismissible, auto-hides). |

## `icons.ts`

One `import '@m3e/icons/outlined/<name>'` per icon used; each import registers
an SVG with `m3e-icon` (no font or CDN request). Add a line here before using
a new icon name — unregistered names render blank. Not every Material Symbol
exists in the package (e.g. `expand_more`); check
`node_modules/@m3e/icons/dist/outlined/`.

## `skeletons.tsx` — loading states

Page-shaped placeholders built from `Skeleton`. Pages show them on first load;
refetches keep the previous data instead.

| Export | Used by |
| --- | --- |
| `CardGridSkeleton({ view, count, variant? })` | Library, Lorebooks, Personas; route `Suspense` fallback |
| `CharacterDetailSkeleton` | CharacterDetailPage |
| `LorebookDetailSkeleton` | LorebookDetailPage |
| `PersonaEditorSkeleton` | PersonaEditorPage |
| `ChatViewSkeleton` | ChatViewPage |
| `ImportLogSkeleton({ rows? })` | ImportsPage activity log |
| `SettingsSkeleton` | SettingsPage |
| `RowsSkeleton({ rows? })` | chat list, persona link dialog |
| `LineSkeleton`, `BlockSkeleton` | building blocks |

---

## `theme/ThemeProvider.tsx` — theme preferences

| Export | Description |
| --- | --- |
| `ThemeProvider` | Context provider (in `main.tsx`). Applies prefs to `<m3e-theme id="app-theme">` (`color`, `scheme`, `variant`, `contrast`), syncs the `.dark` class on `<html>`, follows OS changes when `scheme` is `auto`, and persists to `localStorage['chartreuse-theme']`. |
| `useAppTheme()` | → `{ prefs, dark, update(partial), toggleDark() }`. `dark` is the resolved mode; `toggleDark` sets an explicit `light`/`dark` scheme. |
| `SEED_PRESETS` | `{ name, color }[]` — swatches offered in Settings. |
| `DEFAULT_THEME` | `{ seed: '#d97757', scheme: 'auto', variant: 'tonal-spot', contrast: 'standard' }`. |
| types | `ThemePrefs`, `ColorScheme`, `ThemeVariant`, `ContrastLevel`. |

---

## `ui.tsx` — primitives

| Export | Props | Behavior |
| --- | --- | --- |
| `Snippet` | `text`, `className?` | Renders an FTS snippet: segments between `\u0001` and `\u0002` become `<mark class="snippet-mark">`; the rest is plain text in `text-ink-muted`. No HTML parsing. |
| `TagChip` | `tag`, `active?`, `onClick?` | Clickable → `m3e-filter-chip` (`active` = selected). Static → lightweight `<span class="m3-chip">` (lists can render hundreds). |
| `Badge` | `children`, `tone?: 'neutral' \| 'accent'` | Small uppercase pill (spec, origin, flags, import actions). |
| `EmptyState` | `title`, `hint?` | Surface card with title and muted hint — empty and error states. |
| `Section` | `children`, `className?`, `as?: 'section'\|'div'\|'aside'` | Standard M3 panel: extra-large corners, `bg-surface`, `p-5`. |
| `formatDate(value)` | ISO / `YYYY-MM-DD HH:MM:SS` string → string | Locale date + time (`dateStyle: medium`, `timeStyle: short`); returns the input if unparseable. |
| `Pagination` | `page`, `total`, `limit`, `onPage(p)` | Prev/next icon buttons with "Page X of Y · N total"; renders nothing when ≤ 1 page. |
| `SearchBar` | `value`, `onChange(v)`, `placeholder?`, `autoFocus?` | Search `TextField` with local state; pushes upstream after **300 ms** of no typing; resyncs when `value` changes externally. |
| `Monogram` | `name`, `className?` | Primary-container box with the first letter of `name` (uppercase, `?` if empty) — avatar fallback. Size the letter via `[&>span]:text-*`. |
| `contrastText(hex)` | `#rrggbb` → `'#1a1a18' \| '#ffffff'` | WCAG relative luminance; dark text when luminance > 0.45. |
| `GroupChip` | `name`, `color`, `dot?`, `onClick?`, `active?` | Persona-group chip with inline background color + `contrastText` text; `dot` = 10 px color dot with `title`. |
| `ViewMode` | type `'grid' \| 'list'` | |
| `useViewMode(storageKey, fallback)` | → `[mode, setMode]` | View mode persisted in `localStorage[storageKey]`. |
| `ViewToggle` | `mode`, `onChange` | Icon `Segmented` (grid / list). |

---

## `filters.tsx` — filter controls

| Export | Props | Behavior |
| --- | --- | --- |
| `TagSuggest` | `options: TagCount[]`, `taken: string[]`, `onAdd(tag)`, `placeholder` | Autocomplete text field. Filters options by case-insensitive substring, hides `taken`, max 8, shows counts. Enter adds the first match; Esc closes; outside mousedown closes; picking clears the input. Only existing tags can be added. |
| `RemovablePill` | `tag`, `excluded?`, `onRemove` | `m3e-input-chip` with remove button; `excluded` = error colors with "not:" prefix. Also used for connected characters in the persona editor. |
| `Segmented<T>` | — | Re-export of the `m3.tsx` wrapper. |
| `FieldsDropdown` | `allFields`, `selected`, `onChange` | Button opening an `m3e-menu` of checkbox items (underscores shown as spaces) + "reset (search all fields)". Empty selection = all fields. |
| `CommitNumberInput` | `value`, `onCommit`, `placeholder` | Number field (min 0) that commits on blur or Enter; empty → `''`, otherwise `max(0, Number(x) \|\| 0)`; avoids refetch per keystroke. |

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

- `Segmented` Write / Preview tabs; fixed height 28 rem, extra-large corners,
  outline ring that thickens to primary on focus.
- **Write**: a transparent `<textarea>` layered over an `aria-hidden` `<pre>`
  that shows syntax-highlighted text. Both layers share identical metric
  classes (`METRICS`: pre-wrap, break-words, p-3, mono text-sm, leading-relaxed)
  and scroll is synced from textarea → pre, so the colored text stays aligned
  with the caret. A trailing `\n` keeps heights equal.
- `highlightMarkdown()` is a **lossless** line tokenizer (every input
  character emitted once, color-only styles using M3 roles: code → tertiary,
  link text → primary, URLs/quotes → secondary): fenced code blocks, headings,
  blockquotes, list markers, and inline code / bold / italic / links.
- **Preview**: `react-markdown` **without** `rehype-raw` (HTML never rendered);
  "Nothing to preview." when blank.
- Used by the persona editor for descriptions.

---

## `JsonModal.tsx`

```ts
<JsonModal title data loading? error? onClose />
```

Wide `Dialog` showing `JSON.stringify(data, null, 2)` tokenized into colored
spans (keys primary, strings secondary, numbers primary, booleans/null
tertiary, punctuation muted). The header has a copy icon button (toast
"JSON copied"). Shows a linear progress bar while loading and "Could not
load: …" on error. Used for the character "Raw JSON" view.

---

## `ImportModal.tsx`

Opened from the app bar **Import** button; available on every page.

- Drop zone (button) — dashed outline, primary-container highlight on
  drag-over; click opens a hidden multi-file input
  (`.png,.json,image/png,application/json`).
- Only files ending in `.png`/`.json` are accepted; duplicates by
  `name:size` are ignored. Selected list with per-file remove and "Clear".
- **Import (n)** (dialog action) → `api.importCards(files)`
  (`POST /api/imports/upload`, one multipart `file` field per file). While
  pending: "Importing…", a linear progress bar, and the dialog cannot be
  dismissed.
- Results: summary "X imported · Y skipped · Z failed" and per-file rows with
  outcome label — Imported (primary; filename links to the character and
  closes the dialog), "Skipped (already in library)", Quarantined / Failed
  (error color; error in tooltip).
- On any `imported` result, invalidates `characters` and `tags`.

---

## `PersonaLinkModal.tsx`

```ts
<PersonaLinkModal characterId characterName linkedIds onClose />
```

- `Dialog` listing up to 100 personas (`['personas','link-modal', q]`), with
  a search bar (autofocus) and a rows skeleton while loading.
- Each row: avatar/monogram, name, group dot, and **Connect** (`POST
  /api/personas/:pid/characters/:cid`) or **Disconnect** (`DELETE …`).
  Connected rows use a secondary-container background.
- On success invalidates `['character', characterId]` and `personas`;
  `linkedIds` comes from the refetched character detail.
- Empty: "No personas match the search" / "No personas yet — create one on the
  Personas page".
- Writes always go through persona-side endpoints (connections are owned by personas).

---

## Modal pattern

All modals (including `GroupManagerModal` in `PersonasPage.tsx`) use the
`Dialog` wrapper and are mounted conditionally:

```tsx
{open && (
  <Dialog header="Title" onClose={() => setOpen(false)} actions={<Button …>Done</Button>}>
    …
  </Dialog>
)}
```

`m3e-dialog` provides the scrim, focus trap, Esc handling and scroll lock.
