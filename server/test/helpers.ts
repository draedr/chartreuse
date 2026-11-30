import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { openDb, type Db } from '../src/db/connection.js';

export const FIXTURES = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  'fixtures',
);

export function fixturePath(...parts: string[]): string {
  return path.join(FIXTURES, ...parts);
}

export async function readFixture(...parts: string[]): Promise<Buffer> {
  return readFile(fixturePath(...parts));
}

export function readFixtureSync(...parts: string[]): Buffer {
  return readFileSync(fixturePath(...parts));
}

export async function readFixtureJson(...parts: string[]): Promise<unknown> {
  return JSON.parse((await readFixture(...parts)).toString('utf8'));
}

// ---------- test database ----------

let container: PostgreSqlContainer | null = null;
let containerUrl: string | null = null;

/**
 * Starts (once per test process) a throwaway Postgres container. Docker must
 * be available on the host. Suites then call `createTestDb()` for an isolated
 * database with migrations applied.
 */
export async function startPostgres(): Promise<string> {
  if (!container) {
    container = await new PostgreSqlContainer('postgres:18-alpine').start();
    containerUrl = container.getConnectionUri();
  }
  return containerUrl!;
}

export async function stopPostgres(): Promise<void> {
  if (container) {
    await container.stop();
    container = null;
    containerUrl = null;
  }
}

/** Per-suite Postgres database with migrations applied. Close it in afterAll. */
export async function createTestDb(): Promise<Db> {
  const url = await startPostgres();
  // Unique database name per suite (replaces the path segment).
  const dbName = `chartreuse_test_${Date.now()}_${Math.floor(Math.random() * 1e9)}`;
  const admin = openDb({ url, max: 2 });
  await admin.db.execute(`CREATE DATABASE ${dbName}`); // eslint-disable-line
  await admin.close();
  const db = openDb({ url: `${url.replace(/\/[^/]+$/, '')}/${dbName}`, max: 10 });
  await db.migrate();
  return db;
}