import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Hono } from 'hono';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/api/app.js';
import { applyStoredSettings, loadEnvConfig } from '../src/config.js';
import type { Db } from '../src/db/connection.js';
import { Storage } from '../src/files/storage.js';
import { Repository } from '../src/importer/repository.js';
import type { AppContext } from '../src/context.js';
import { createTestDb, stopPostgres } from './helpers.js';

let tmp: string;
let db: Db;
let app: Hono;

const json = async (res: Response) => (await res.json()) as any; // eslint-disable-line

const putSettings = (body: unknown) =>
  app.request('/api/settings', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

beforeAll(async () => {
  tmp = mkdtempSync(path.join(tmpdir(), 'chartreuse-settings-'));
  const storage = new Storage(path.join(tmp, 'data'));
  db = await createTestDb();
  const envConfig = {
    ...loadEnvConfig({
      PORT: '3000',
      DATABASE_URL: 'postgres://test:test@localhost:5432/test',
      DATA_DIR: path.join(tmp, 'data'),
      WATCH_CARDS_DIR: path.join(tmp, 'watch/cards'),
      WATCH_LOREBOOKS_DIR: path.join(tmp, 'watch/lorebooks'),
      RENDER_HTML: 'false',
    }),
    dataDir: storage.dataDir,
  };
  const config = await applyStoredSettings(db, envConfig);
  app = buildApp({ db, storage, repo: new Repository(db), config });
});

afterAll(async () => {
  await db.close();
  rmSync(tmp, { recursive: true, force: true });
  await stopPostgres();
});

describe('renderHtml setting', () => {
  it('defaults to false', async () => {
    expect((await json(await app.request('/api/settings'))).renderHtml).toBe(false);
  });

  it('toggles via PUT and survives a fresh applyStoredSettings()', async () => {
    expect((await json(await putSettings({ renderHtml: true }))).renderHtml).toBe(true);
    expect((await json(await app.request('/api/settings'))).renderHtml).toBe(true);

    // Re-derive config from the persisted settings table (simulates a reboot).
    const reloaded = await applyStoredSettings(db, {
      ...loadEnvConfig({
        PORT: '3000',
        DATABASE_URL: 'postgres://test:test@localhost:5432/test',
        DATA_DIR: path.join(tmp, 'data'),
        WATCH_CARDS_DIR: path.join(tmp, 'watch/cards'),
        WATCH_LOREBOOKS_DIR: path.join(tmp, 'watch/lorebooks'),
        RENDER_HTML: 'false',
      }),
      dataDir: tmp,
    });
    expect(reloaded.renderHtml).toBe(true);
  });

  it('rejects a non-boolean value', async () => {
    expect((await putSettings({ renderHtml: 'yes' })).status).toBe(400);
  });

  it('accepts cron schedules for folder scans', async () => {
    const res = await json(await putSettings({ scanCronCards: '*/10 * * * *' }));
    expect(res.scanCronCards).toBe('*/10 * * * *');
    expect((await putSettings({ scanCronCards: 'not a cron' })).status).toBe(400);
  });
});