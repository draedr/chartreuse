# Frontend — Overview

Package `@chartreuse/web` (`web/`). A React 18 single-page application built
with Vite 6. The UI uses Material 3 Expressive web components from
[m3e](https://github.com/matraic/m3e) (`@m3e/web` + `@m3e/react`), with
Tailwind CSS 4 for layout. TanStack Query holds server state and React
Router 6 handles routing. It talks only to the backend's `/api` routes.

Related pages: [pages.md](pages.md) · [components.md](components.md) ·
[../backend/api-reference.md](../backend/api-reference.md).

---

## 1. Stack and tooling

| Concern | Choice |
| --- | --- |
| Framework | React 18 (`StrictMode`), function components + hooks only |
| Routing | `react-router-dom` 6 (`BrowserRouter`, `<Routes>`), pages lazy-loaded |
| Server state | `@tanstack/react-query` 5 (`staleTime: 10s`, `retry: 1` defaults) |
| Components | `@m3e/web` / `@m3e/react` 2.13.8 (Lit web components, pinned exactly), wrapped in `components/m3.tsx` |
| Icons | `@m3e/icons` 1.0.24 — self-hosted outlined Material Symbols SVGs, registered per icon in `components/icons.ts` |
| Styling | Tailwind CSS 4 via `@tailwindcss/vite`; the Tailwind tokens in `src/theme.css` map onto the M3 `--md-sys-*` roles |
| Markdown | `react-markdown` 10; `rehype-raw` only when HTML rendering is enabled |
| Fonts | `@fontsource-variable/roboto-flex` (UI + headings), `/jetbrains-mono` (code) — bundled, no CDN |
| Types | `@chartreuse/shared` for every API payload |
| Build | `tsc -p tsconfig.json && vite build` → `web/dist` |
| Dev | `npm run dev:web` → Vite on `:5173`, proxy `/api` → `API_PROXY` (default `http://localhost:3000`) |
| Tests | none |

No global state library: server data lives in the Query cache, view state in
the URL, and per-browser preferences in `localStorage`.

m3e is imported per module (`@m3e/react/button`, …), never via the `/all`
bundles, so only the components in use are shipped.

---

## 2. File layout

```text
web/
├── index.html            <m3e-theme id="app-theme"> wrapping #root; inline script applies the saved theme before paint
├── vite.config.ts        react + tailwind plugins, /api proxy
└── src/
    ├── main.tsx          font + m3e theme + theme.css imports, ThemeProvider, QueryClientProvider, BrowserRouter
    ├── App.tsx           top app bar (brand, nav, Import button, light/dark toggle) + lazy route table
    ├── theme.css         Tailwind import, Tailwind→M3 token bridge, helper classes, .markdown-preview styles
    ├── theme/
    │   └── ThemeProvider.tsx   theme prefs (seed/scheme/variant/contrast), useAppTheme(), SEED_PRESETS
    ├── api/client.ts     request<T>() wrapper, `api` method object, URL helper functions
    ├── components/
    │   ├── m3.tsx              m3e wrappers: Icon, Button, LinkButton, IconButton, Select, TextField,
    │   │                       Switch, Segmented, Dialog, Skeleton, LoadingIndicator, LinearProgress, toast
    │   ├── icons.ts            registers every icon name used (one import per icon)
    │   ├── skeletons.tsx       page-shaped skeleton loaders
    │   ├── ui.tsx              Snippet, TagChip, Badge, EmptyState, Section, Pagination, SearchBar,
    │   │                       Monogram, GroupChip, contrastText, formatDate, ViewToggle/useViewMode
    │   ├── filters.tsx         TagSuggest, RemovablePill, Segmented (re-export), FieldsDropdown, CommitNumberInput
    │   ├── RichText.tsx        RichText renderer + useRenderHtml()
    │   ├── MarkdownEditor.tsx  highlighted textarea overlay + preview tab
    │   ├── JsonModal.tsx       syntax-highlighted JSON viewer dialog
    │   ├── ImportModal.tsx     card upload dialog
    │   └── PersonaLinkModal.tsx  connect/disconnect personas for a character
    └── pages/
        ├── LibraryPage.tsx         /
        ├── CharacterDetailPage.tsx /characters/:id   (+ ChatsSection, FieldSection, GreetingsSection)
        ├── ChatViewPage.tsx        /characters/:id/chats/:chatId
        ├── LorebooksPage.tsx       /lorebooks
        ├── LorebookDetailPage.tsx  /lorebooks/:id
        ├── PersonasPage.tsx        /personas        (+ GroupManagerModal)
        ├── PersonaEditorPage.tsx   /personas/new, /personas/:id
        ├── ImportsPage.tsx         /imports
        └── SettingsPage.tsx        /settings
```

---

## 3. Application shell (`App.tsx`)

- **Top app bar** (sticky, blurred): "Chartreuse" brand link → `/`; nav links
  with icons — Library (`/`, `end` match), Lorebooks, Personas, Imports,
  Settings. The active link gets a secondary-container pill. Below the `lg`
  breakpoint only the icons are shown (the label stays in `title` /
  `aria-label`). A filled **Import** button opens `ImportModal`; an icon
  button toggles light/dark (`toggleDark`).
- **Main**: `max-w-6xl` centered container.
- **Code splitting**: every page and `ImportModal` load through `React.lazy`.
  The route `<Suspense>` fallback is a card-grid skeleton.

### Route table

| Path | Component | Notes |
| --- | --- | --- |
| `/` | `LibraryPage` | Character grid/list with search & filters |
| `/characters/:id` | `CharacterDetailPage` | Card / Chats tabs |
| `/characters/:id/chats/:chatId` | `ChatViewPage` | Chat reader |
| `/lorebooks` | `LorebooksPage` | |
| `/lorebooks/:id` | `LorebookDetailPage` | |
| `/personas` | `PersonasPage` | Groups + personas |
| `/personas/new` | `PersonaEditorPage` | Create mode (no `:id`) |
| `/personas/:id` | `PersonaEditorPage` | Edit mode |
| `/imports` | `ImportsPage` | |
| `/settings` | `SettingsPage` | |
| `*` | `<Navigate to="/" replace />` | Unknown routes redirect home |

In production the backend serves `index.html` for any non-file path, so deep
links work.

---

## 4. API client (`src/api/client.ts`)

- `request<T>(url, init?)` — `fetch`; on non-2xx, tries to read
  `{ error }` from the JSON body and throws `new Error(error || "<status> <statusText>")`;
  on success returns `res.json()`. All URLs are relative (`/api/...`).
- `api` object — one method per endpoint (see table). List methods take a
  `URLSearchParams`; write methods send JSON (`Content-Type: application/json`),
  except uploads (`FormData`) and the persona avatar (raw `File` body with
  `Content-Type: image/png`).
- URL helpers (used directly in `<img src>` / `<a href>`, not fetched):
  `avatarUrl(id, updatedAt)` and `personaAvatarUrl(id, updatedAt)` (append
  `?v=<updatedAt>` for cache busting), `characterExportUrl(id)`,
  `lorebookExportUrl(id)`, `chatDownloadUrl(chatId)`.
- `PersonaWriteBody` = `{ name?, subtitle?, description?, groupId?: number|null, characterIds?: number[] }`.

| `api.` method | HTTP |
| --- | --- |
| `characters(params)` / `character(id)` / `characterRaw(id)` / `deleteCharacter(id)` | `GET /api/characters?…`, `GET /:id`, `GET /:id/raw`, `DELETE /:id` |
| `lorebooks(params)` / `lorebook(id)` / `deleteLorebook(id)` | `/api/lorebooks…` |
| `tags()` | `GET /api/tags` |
| `characterChats(cid)` / `uploadChat(cid, file)` / `chat(id)` / `renameChat(id, name)` / `deleteChat(id)` | chats endpoints |
| `personas(params)` / `persona(id)` / `createPersona(body)` / `updatePersona(id, body)` / `deletePersona(id)` | personas endpoints |
| `putPersonaAvatar(id, file)` / `deletePersonaAvatar(id)` | avatar endpoints |
| `linkPersonaCharacter(pid, cid)` / `unlinkPersonaCharacter(pid, cid)` | link endpoints |
| `personaGroups()` / `createPersonaGroup(b)` / `updatePersonaGroup(id, b)` / `deletePersonaGroup(id)` | group endpoints |
| `imports(params)` / `importStatus()` / `quarantine(kind?)` / `retryQuarantine(id)` / `rescan()` / `importCards(files)` | imports endpoints |
| `settings()` / `putSettings(body)` / `reindex()` | settings + admin |

---

## 5. Server-state management (TanStack Query)

Defaults (`main.tsx`): `staleTime: 10_000`, `retry: 1`. Mutations use
`useMutation` and invalidate related keys on success. List queries use
`placeholderData: keepPreviousData`, so a filter change keeps the old results
on screen (dimmed) instead of flashing a skeleton.

### 5.1 Query keys

| Key | Fetches | Used by |
| --- | --- | --- |
| `['characters', qs]` | `api.characters` | LibraryPage (qs = serialized params) |
| `['character', id]` | `api.character` | CharacterDetailPage |
| `['character-raw', id]` | `api.characterRaw` | CharacterDetailPage (enabled only when the Raw JSON dialog opens; `staleTime: Infinity`) |
| `['character-chats', id]` | `api.characterChats` | CharacterDetailPage (tab count) + ChatsSection (same key → one fetch) |
| `['character-suggest', q]` | `api.characters({q, fields:'name', limit:8})` | PersonaEditor CharacterSuggest |
| `['tags']` | `api.tags` | LibraryPage |
| `['lorebooks', qs]` / `['lorebook', id]` | lorebooks | LorebooksPage / LorebookDetailPage |
| `['personas', qs]` | `api.personas` | PersonasPage |
| `['personas', 'link-modal', q]` | `api.personas({limit:100, q})` | PersonaLinkModal |
| `['persona', id]` | `api.persona` | PersonaEditorPage |
| `['persona-groups']` | `api.personaGroups` | PersonasPage, GroupManagerModal, PersonaEditorPage |
| `['chat', id]` | `api.chat` | ChatViewPage |
| `['import-status']` | `api.importStatus` | ImportsPage (polls 1 s while a batch is active, else 2 s) |
| `['imports', kind]` | `api.imports({limit:100, kind})` | ImportsPage (polls 1.5 s while importing, else 5 s) |
| `['quarantine', kind]` | `api.quarantine` | ImportsPage (polls 5 s) |
| `['settings']` | `api.settings` | SettingsPage, `useRenderHtml()` (`staleTime: 60s`) |

### 5.2 Invalidation map

| After | Invalidates |
| --- | --- |
| Card upload with ≥ 1 `imported` | `characters`, `tags` |
| Link/unlink persona (dialog) | `['character', id]`, `personas` |
| Persona save | `personas`, `['persona', id]`, `persona-groups` |
| Persona delete | `personas` |
| Group create/update/delete | `persona-groups`, `personas` |
| New group from editor | `persona-groups` |
| Chat upload / rename / delete | `['character-chats', id]` |
| Rescan | `imports`, `import-status` |
| Quarantine retry | `quarantine`, `imports` |
| Settings save / render toggle | `settings` |

---

## 6. View state in the URL

List pages keep all filter state in query parameters (bookmarkable, back-button
friendly) and update them with `setSearchParams(next, { replace: true })`:

- Any change other than `page` removes `page` (resets to page 1).
- Empty string / `null` values delete the parameter.
- `LibraryPage` and `PersonasPage` build the next params from
  `window.location.search` (not the render snapshot) so several rapid updates
  compose instead of overwriting each other.
- The page forwards its URL params to the API almost 1:1 (see pages.md).

## 7. Per-browser preferences (`localStorage`)

| Key | Values | Meaning |
| --- | --- | --- |
| `chartreuse-theme` | JSON `{ seed, scheme, variant, contrast }` | Theme: seed color (hex, default `#d97757`); `scheme` `light` / `dark` / `auto` (follow OS); M3 palette `variant`; `contrast` `standard` / `medium` / `high`. Legacy plain `"light"` / `"dark"` values are migrated. Applied pre-paint in `index.html`. |
| `chartreuse-view-characters` | `grid` \| `list` | Library view mode (default grid). |
| `chartreuse-view-lorebooks` | `grid` \| `list` | Lorebooks view mode (default list). |

The **render HTML** preference is *not* local — it is a server setting
(`Settings.renderHtml`) shared by all browsers.

---

## 8. Theming and design language

The design language is Material 3 Expressive via m3e.

- `index.html` places `<m3e-theme id="app-theme" motion="expressive">`
  directly under `<body>`, wrapping `#root`. m3e generates the full
  `--md-sys-color-*` scheme from the seed color and applies it to the whole
  document, so overlays appended to `<body>` (menus, snackbars) are themed
  too.
- `ThemeProvider` (`src/theme/ThemeProvider.tsx`) owns the preferences. It
  writes `color` / `scheme` / `variant` / `contrast` onto that element, keeps
  the `.dark` class on `<html>` in sync for Tailwind's `dark:` variant, and
  persists them to `localStorage`. `useAppTheme()` returns
  `{ prefs, dark, update, toggleDark }`. `SEED_PRESETS` lists the swatches
  shown in Settings.
- `src/theme.css` bridges the Tailwind color utilities to M3 roles, so pages
  keep using `bg-surface`, `text-ink-muted`, … :

| Tailwind token | M3 role |
| --- | --- |
| `paper` | `surface` (page background) |
| `surface` / `surface-2` / `surface-3` | `surface-container-low` / `-container` / `-container-high` |
| `line` / `outline` | `outline-variant` / `outline` |
| `ink` / `ink-muted` | `on-surface` / `on-surface-variant` |
| `accent`, `accent-deep` / `on-accent` | `primary` / `on-primary` |
| `accent-soft` / `on-accent-soft` | `secondary-container` / `on-secondary-container` |
| `primary-container`, `tertiary-container` (+ `on-…`) | same-named roles |
| `secondary`, `tertiary` | same-named roles |
| `danger` / `danger-container` / `on-danger-container` | `error` / `error-container` / `on-error-container` |

- Shape: `rounded-card` = M3 large corner (16 px); `--radius-xl-m3` = extra
  large (28 px), used for cards and panels.
- Helper classes:
  - `.m3-tile`: tonal hover plus a corner morph on cards.
  - `.density-2` / `.density-3`: compact m3e controls.
  - `.m3-chip` / `.m3-chip-outline`: lightweight static chips for long lists.
  - `.danger-icon` / `.danger-button`: error-colored m3e buttons.
  - `m3e-input-chip.excluded-chip`: chips for excluded tags.
- m3e components render in shadow DOM. Style them with `--m3e-*` custom
  properties or attributes, not with Tailwind classes aimed at their
  internals.
- Fonts: Roboto Flex for everything (`font-display` and `font-sans`),
  JetBrains Mono for `font-mono`.
- `.markdown-preview` holds hand-written styles for rendered markdown, since no
  typography plugin is used.
- `mark, .snippet-mark` style search-hit highlights.
- Runtime colors (persona groups) are applied with inline `style`;
  `contrastText()` picks black or white text by luminance.

---

## 9. Conventions

- One page component per route in `pages/`; page-private subcomponents live
  in the same file (e.g. `CardTile`, `ChatsSection`, `GroupManagerModal`).
- Use the wrappers in `components/m3.tsx` rather than m3e elements directly.
  Add new icon names to `components/icons.ts`, because unregistered icons
  render blank.
- Never render untrusted HTML with `dangerouslySetInnerHTML`; highlighting
  (`Snippet`, `JsonModal`, `MarkdownEditor`) tokenizes into React spans.
- Modals use the `Dialog` wrapper (`m3e-dialog`). It is open while mounted,
  and Esc, the backdrop and the close button all call `onClose`.
- Destructive actions ask `window.confirm`; rename uses `window.prompt`.
- On first load, pages show a page-shaped skeleton from `skeletons.tsx` (no
  spinners). Errors and empty states use `EmptyState`. Mutation feedback goes
  through the `toast()` snackbar.
- Images use `loading="lazy"` in lists; missing avatars fall back to `Monogram`.
- Timestamps (ISO strings from the API) are shown in the browser locale with
  `formatDate()`.

---

## 10. Known quirks and gaps

- Character page persona avatars use `personaAvatarUrl(p.id, '')` (no
  cache-busting version), so a changed persona avatar can show stale for up to
  a day there.
- Deleting a character or lorebook navigates back without invalidating the list
  query; the deleted item can appear until the 10 s `staleTime` elapses / refetch.
- `LorebooksPage` builds the next params from the render snapshot (unlike
  Library/Personas).
- Editing persona links from the persona editor does not invalidate
  `['character', id]`; open character pages refresh on their next refetch.
- **Bug:** the Library "Creator" advanced filter writes `creator` to the URL
  but `LibraryPage` never forwards it to `GET /api/characters`, so it has no
  effect.
- No React error boundary and no frontend tests.
- The main bundle is large (~870 kB minified) because m3e's color and motion
  code lands in the entry chunk; pages themselves are split.
