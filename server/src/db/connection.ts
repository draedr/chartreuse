import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate as drizzleMigrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import * as schema from './schema.js';

export type Db = ReturnType<typeof openDb>;

export interface DbConfig {
  url: string;
  /** Default 10: one process hosts both the API and the importer. */
  max?: number;
}

/** Migration folder shipped with the build (drizzle-kit generated + hand-written FTS DDL). */
export const MIGRATIONS_DIR = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  'migrations',
);

/**
 * Opens a PostgreSQL connection pool with a Drizzle instance. Migrations are
 * applied via `migrate()` (call it once at boot).
 */
export function openDb({ url, max = 10 }: DbConfig) {
  const pool = new Pool({
    connectionString: url,
    max,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });
  const db = drizzle(pool, { schema });
  return {
    pool,
    db,
    schema,
    /** Applies pending migrations from `migrationsFolder` (default: next to dist). */
    async migrate(migrationsFolder: string = MIGRATIONS_DIR) {
      await drizzleMigrate(db, { migrationsFolder });
    },
    async close() {
      await pool.end();
    },
  };
}