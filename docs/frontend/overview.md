# Frontend — Overview

Package `@chartreuse/web` (`web/`). A React 18 single-page application built
with Vite 6, styled with Tailwind CSS 4, using TanStack Query for server state
and React Router 6 for routing. It talks only to the backend's `/api` routes.

Related pages: [pages.md](pages.md) · [components.md](components.md) ·
[../backend/api-reference.md](../backend/api-reference.md).

---

## 1. Stack and tooling

| Concern | Choice |
| --- | --- |
| Framework | React 18 (`StrictMode`), function components + hooks only |
| Routing | `react-router-dom` 6 (`BrowserRouter`, `<Routes>`) |
| Server state | `@tanstack/react-query` 5 (`staleTime: 10s`, `retry: 1` defaults) |
| Styling | Tailwind CSS 4 via `@tailwindcss/vite`; tokens in `src/theme.css` (`@theme`) |
| Markdown | `react-markdown` 10; `rehype-raw` only when HTML rendering is enabled |
| Fonts | `@fontsource-variable/lora`, `/inter`, `/jetbrains-mono` (bundled, no CDN) |
| Types | `@chartreuse/shared` for every API payload |
| Build | `tsc -p tsconfig.json && vite build` → `web/dist` |
| Dev | `npm run dev:web` → Vite on `:5173`, proxy `/api` → `API_PROXY` (default `http://localhost:3000`) |
| Tests | none |

No global state library: server data lives in the Query cache, view state in
the URL, and per-browser preferences in `localStorage`.

---

## 2. File layout

```text
web/
├── index.html            mounts #root; inline script applies the dark class before paint
├── vite.config.ts        react + tailwind plugins, /api proxy
└── src/
    ├── main.tsx          font + theme.css imports, QueryClientProvider, BrowserRouter
    ├── App.tsx           sticky header (brand, nav, Import button, theme toggle) + route table
    ├── theme.css         Tailwind import, dark variant, color/font tokens, .markdown-preview styles
    ├── api/client.ts     request<T>() wrapper, `api` method object, URL helper functions
    ├── components/
    │   ├── ui.tsx              Snippet, TagChip, Badge, Spinner, LoadingState, EmptyState,
    │   │                       Pagination, SearchBar, Monogram, GroupChip, contrastText,
    │   │                       ViewToggle/useViewMode, useTheme
    │   ├── filters.tsx         TagSuggest, RemovablePill, Segmented, FieldsDropdown, CommitNumberInput
    │   ├── RichText.tsx        RichText renderer + useRenderHtml()
    │   ├── MarkdownEditor.tsx  highlighted textarea overlay + preview tab
    │   ├── JsonModal.tsx       syntax-highlighted JSON viewer modal
    │   ├── ImportModal.tsx     card upload modal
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

- **Header** (sticky, blurred): "Chartreuse" brand link → `/`; nav links
  Library (`/`, `end` match), Lorebooks, Personas, Imports, Settings (active
  link highlighted); **Import** button opens `ImportModal`; theme toggle (☀️/🌙).
- **Main**: `max-w-6xl` centered container.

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
`useMutation` and invalidate related keys on success.

### 5.1 Query keys

| Key | Fetches | Used by |
| --- | --- | --- |
| `['characters', qs]` | `api.characters` | LibraryPage (qs = serialized params) |
| `['character', id]` | `api.character` | CharacterDetailPage |
| `['character-raw', id]` | `api.characterRaw` | CharacterDetailPage (enabled only when the Raw JSON modal opens; `staleTime: Infinity`) |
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
| Link/unlink persona (modal) | `['character', id]`, `personas` |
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
| `chartreuse-theme` | `dark` \| `light` | Theme; absent → OS `prefers-color-scheme`. Applied pre-paint in `index.html`. |
| `chartreuse-view-characters` | `grid` \| `list` | Library view mode (default grid). |
| `chartreuse-view-lorebooks` | `grid` \| `list` | Lorebooks view mode (default list). |

The **render HTML** preference is *not* local — it is a server setting
(`Settings.renderHtml`) shared by all browsers.

---

## 8. Theming and design language (`src/theme.css`)

- Tailwind 4 `@theme` tokens; dark mode is class-based
  (`@custom-variant dark (&:where(.dark, .dark *))`) toggled on `<html>`.
- Palette ("warm ivory" light / "warm charcoal" dark), referenced as Tailwind
  color utilities (`bg-paper`, `text-ink-muted`, `border-line`, `bg-accent`, …):

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `paper` | `#faf9f5` | `#262624` | page background |
| `surface` | `#ffffff` | `#2f2f2c` | cards/panels |
| `surface-2` | `#f4f2ec` | `#383835` | insets, code, image placeholders |
| `line` | `#e8e4da` | `#3f3e39` | borders |
| `ink` | `#3d3929` | `#eceae2` | text |
| `ink-muted` | `#8a8572` | `#a8a595` | secondary text |
| `accent` | `#d97757` | `#d97757` | primary buttons, focus |
| `accent-deep` | `#c05d3d` | `#e08a6c` | links, active states |
| `accent-soft` | `#f5e5de` | `#46342c` | chips, highlights, `<mark>` |
| `danger` | `#b3582f` | `#e0815c` | destructive actions, errors |

- Fonts: `font-display` Lora (headings, names), `font-sans` Inter (UI),
  `font-mono` JetBrains Mono. Radius token `rounded-card` = 1 rem.
- `.markdown-preview` — hand-written styles for rendered markdown (headings,
  lists, blockquote, code, links, hr) since no typography plugin is used.
- `mark, .snippet-mark` — search-hit highlight.
- Runtime colors (persona groups) are applied with inline `style`, with
  `contrastText()` picking black/white text by luminance.

---

## 9. Conventions

- One page component per route in `pages/`; page-private subcomponents live
  in the same file (e.g. `CardTile`, `ChatsSection`, `GroupManagerModal`).
- Never render untrusted HTML with `dangerouslySetInnerHTML`; highlighting
  (`Snippet`, `JsonModal`, `MarkdownEditor`) tokenizes into React spans.
- Modals: fixed overlay, click backdrop or press Esc to close, lock body scroll
  while open (`document.body.style.overflow = 'hidden'`).
- Destructive actions ask `window.confirm`; rename uses `window.prompt`.
- Loading → `LoadingState`; errors / empty → `EmptyState`.
- Images use `loading="lazy"` in lists; missing avatars fall back to `Monogram`.
- Timestamps are shown as the raw server string (UTC, `YYYY-MM-DD HH:MM:SS`).

---

## 10. Known quirks and gaps (as of `584c129`)

- `PersonaEditorPage` back link has a class typo (`hover:t ext-accent-deep`),
  so its hover color does not apply.
- Character page persona avatars use `personaAvatarUrl(p.id, '')` (no
  cache-busting version), so a changed persona avatar can show stale for up to
  a day there.
- Deleting a character or lorebook navigates back without invalidating the list
  query; the deleted item can appear until the 10 s `staleTime` elapses / refetch.
- Editing persona links from the persona editor does not invalidate
  `['character', id]`; open character pages refresh on their next refetch.
- **Bug:** the Library "Creator" advanced filter writes `creator` to the URL
  but `LibraryPage` never forwards it to `GET /api/characters`, so it has no
  effect. The input is also uncontrolled (`defaultValue`), so it does not clear
  if the URL param is removed elsewhere.
- No React error boundary and no frontend tests.
- `LorebooksPage` builds the next params from the render snapshot (unlike Library/Personas).
