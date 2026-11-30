# Chartreuse

Chartreuse is a single-user, self-hosted library for SillyTavern character cards
and lorebooks. Drop character cards or world-info files into watch folders and
Chartreuse imports them, stores the original files, indexes their contents, and
makes them searchable from a local web UI.

## What It Does

- Imports SillyTavern character cards from PNG metadata chunks or JSON files.
- Imports standalone lorebooks/world-info JSON files.
- Extracts embedded `character_book` lorebooks from character cards.
- Preserves byte-identical original files for export.
- Indexes character and lorebook fields with PostgreSQL full-text search
  (`tsvector` + GIN, weighted per column, diacritics-stripped).
- Supports tag, creator, origin, lorebook, and entry-key filtering.
- Quarantines malformed files instead of crashing the importer.
- Provides a read-only browser for managing a local card and lorebook archive.
- Scans watch folders on chokidar polling events **and** on cron schedules
  (configurable per folder), all in the background.
- Manages user-created personas: markdown descriptions with a highlighted editor
  and rendered preview, PNG avatars, colored groups, and connections to character
  cards (stored on the persona side; shown on the character detail page).

## Quick Start

The easiest way to run Chartreuse is with Docker Compose:

```bash
# set a password for the database first
echo "POSTGRES_PASSWORD=choose-a-password" > .env

docker compose up --build -d
```

Open <http://localhost:3333>, then drop files into:

- `./watch/cards` for character cards (`.png` or `.json`)
- `./watch/lorebooks` for lorebooks/world-info files (`.json`)

The PostgreSQL database lives in the `chartreuse-pg` Docker volume; application
data (stored originals, avatars, chats, quarantine) lives in `chartreuse-data`.
The default container watch paths are `/watch/cards` and `/watch/lorebooks`;
change the host folders by editing the bind mounts in `docker-compose.yml`.

## Development

Chartreuse is an npm workspace with three packages:

- `shared`: shared TypeScript types
- `server`: Hono API, importer, watcher/cron scheduler, Drizzle + PostgreSQL storage
- `web`: React/Vite frontend

Requirements:

- Node.js 22 or newer
- npm
- Docker (for the test suite and the local database)

Install dependencies:

```bash
npm install
```

Build all packages:

```bash
npm run build
```

Run the API and watcher (requires a PostgreSQL at `DATABASE_URL`; the
easiest is the compose db):

```bash
docker compose up -d db
DATABASE_URL=postgres://chartreuse:choose-a-password@localhost:5432/chartreuse npm run dev:server
```

Run the Vite development server:

```bash
npm run dev:web
```

In development, the API serves on <http://localhost:3000> and the Vite app
serves on <http://localhost:5173>. The Vite app proxies API requests to the
backend.

## Configuration

Configuration is read from environment variables on first boot. See
`.env.example` for defaults:

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `3000` | HTTP port for the backend |
| `DATABASE_URL` | *(required)* | PostgreSQL connection string |
| `DATA_DIR` | `./data` | Stored originals, avatars, chats, and quarantine storage |
| `WATCH_CARDS_DIR` | `./watch/cards` | Folder watched for character cards |
| `WATCH_LOREBOOKS_DIR` | `./watch/lorebooks` | Folder watched for lorebooks |
| `SCAN_CRON_CARDS` | `*/5 * * * *` | Cron schedule for periodic full scans of the cards folder |
| `SCAN_CRON_LOREBOOKS` | `*/5 * * * *` | Cron schedule for periodic full scans of the lorebooks folder |

Watch-folder paths and scan schedules can also be changed from the Settings
page. Stored settings take precedence over environment values after the first
boot. Schedules use standard cron syntax (5 fields, minute-level granularity)
and are validated on save.

## Manual Import

You can import files without relying on the watcher:

```bash
npm run import -- path/to/card.png
npm run import -- path/to/card.json
npm run import -- path/to/worldinfo.json lorebook
```

## Importing SillyTavern Personas

A standalone script imports personas (name, description, avatar) from a
SillyTavern user folder into a running Chartreuse instance:

```bash
node scripts/import-st-personas.mjs <path/to/SillyTavern/data/default-user> <http://localhost:3000>
```

Arguments omitted on the command line are asked for interactively. The script
reads `personas` and `persona_descriptions` from `settings.json` (top level or
under `power_user`, depending on the SillyTavern version) and uploads each
persona's PNG from the `User Avatars` folder. Personas whose name already
exists in Chartreuse are skipped, so re-runs are safe; pass `--force` to import
them anyway.

## Tests

Run the server test suite:

```bash
npm test
```

The tests cover PNG metadata parsing, character/lorebook normalization, the
import pipeline, tsquery construction, and API round trips. Integration suites
spin up a throwaway PostgreSQL container via **testcontainers**, so Docker must
be available on the host.

Regenerate test fixtures:

```bash
npx tsx server/scripts/make-fixtures.ts
```

## Supported Inputs

Character imports:

- Character Card V2 PNG cards with `chara` metadata
- Character Card V3 PNG cards with `ccv3` metadata
- JSON card files, including bare v1-style data

Lorebook imports:

- Standalone SillyTavern world-info JSON
- Keyed-object and array-style world-info entry formats
- Embedded character books from imported character cards

Duplicate files are detected by content hash. When a batch of files is found in
a watch folder, that watcher pauses until the batch finishes, while the other
watcher can continue independently.

## Migrating from SQLite (v0.x)

The PostgreSQL rewrite starts with an empty database — existing SQLite libraries
are **not** migrated automatically. To move an old library:

1. Start the new stack (`docker compose up --build -d`) and let it migrate.
2. Drop your card and lorebook files back into the watch folders — content-hash
   dedup means re-importing the same files rebuilds the same library.
3. Re-upload personas, avatar PNGs, and chat backups from the old `DATA_DIR`
   (their rows and files were user-created, so they need re-creating via the UI
   or the import script).

## API Overview

| Endpoint | Purpose |
| --- | --- |
| `GET /healthz` | Health check |
| `GET /api/characters` | List, search, sort, and filter characters |
| `GET /api/characters/:id` | Character details |
| `GET /api/characters/:id/raw` | Original parsed character JSON |
| `GET /api/characters/:id/avatar` | Character avatar |
| `GET /api/characters/:id/export` | Original character file download |
| `DELETE /api/characters/:id` | Remove a character |
| `GET /api/lorebooks` | List, search, sort, and filter lorebooks |
| `GET /api/lorebooks/:id` | Lorebook details and entries |
| `GET /api/lorebooks/:id/export` | Lorebook/world-info export |
| `DELETE /api/lorebooks/:id` | Remove a standalone lorebook |
| `GET /api/tags` | Tag counts for filters |
| `GET/POST /api/personas` | List/search and create personas |
| `GET/PUT/DELETE /api/personas/:id` | Persona details, edit, remove |
| `GET/PUT/DELETE /api/personas/:id/avatar` | Persona PNG avatar (PUT takes a raw `image/png` body) |
| `GET/POST /api/persona-groups`, `PUT/DELETE /api/persona-groups/:id` | Colored persona groups (deleting a group ungroups its personas) |
| `GET /api/characters/:id/chats`, `GET/PATCH/DELETE /api/chats/:id` | SillyTavern chat backups (upload, view, rename, download, delete) |
| `GET /api/imports` | Import activity |
| `GET /api/imports/status` | Active watcher/import status |
| `GET /api/imports/quarantine` | Quarantined files |
| `POST /api/imports/rescan` | Trigger a full watch-folder rescan |
| `POST /api/imports/quarantine/:id/retry` | Retry a quarantined file |
| `GET /api/settings` | Read watcher settings |
| `PUT /api/settings` | Update watcher settings |
| `POST /api/admin/reindex` | Rebuild the full-text index |

## Architecture

Chartreuse runs as one Node.js process in production, next to a PostgreSQL
container:

- Hono serves the HTTP API.
- The built React SPA is served from the backend.
- Chokidar watches card and lorebook folders (polling; Docker bind mounts don't
  propagate inotify events).
- **node-cron** schedules periodic full scans per folder; scans also run on a
  manual `POST /api/imports/rescan` and at startup.
- Imports run through a serial in-process queue.
- PostgreSQL (Drizzle ORM) stores metadata, import state, and `tsvector`
  full-text indexes; migrations run on boot.
- Original files, avatars, and quarantined files live under `DATA_DIR`.

The frontend is a React/Vite application using TanStack Query and Tailwind CSS.
Shared API-facing types live in the `shared` workspace package.

## Project Layout

```text
.
|-- server/              # API, importer, watcher, database, tests
|-- shared/              # Shared TypeScript types
|-- web/                 # React/Vite frontend
|-- watch/               # Default local import folders
|-- docker-compose.yml   # Self-hosted runtime (app + PostgreSQL)
|-- Dockerfile           # Production image
`-- package.json         # Workspace scripts
```