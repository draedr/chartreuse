import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/connection.js';
import { sql } from 'drizzle-orm';
import { Storage } from '../src/files/storage.js';
import { importFile, markFileRemoved } from '../src/importer/importFile.js';
import { Repository } from '../src/importer/repository.js';
import { createTestDb, fixturePath, readFixture, stopPostgres } from './helpers.js';

let tmp: string;
let db: Db;
let repo: Repository;
let storage: Storage;
let deps: { repo: Repository; storage: Storage };

beforeAll(async () => {
  tmp = mkdtempSync(path.join(tmpdir(), 'chartreuse-test-'));
  storage = new Storage(path.join(tmp, 'data'));
  db = await createTestDb();
  repo = new Repository(db);
  deps = { repo, storage };
});

afterAll(async () => {
  await db.close();
  rmSync(tmp, { recursive: true, force: true });
  await stopPostgres();
});

async function one(query: ReturnType<typeof sql>): Promise<Record<string, unknown> | undefined> {
  const res = await db.db.execute<Record<string, unknown>>(query);
  return res.rows[0];
}

async function all(query: ReturnType<typeof sql>): Promise<Record<string, unknown>[]> {
  const res = await db.db.execute<Record<string, unknown>>(query);
  return res.rows;
}

describe('importFile (cards)', () => {
  it('imports a v2 PNG card with embedded lorebook', async () => {
    const res = await importFile(deps, fixturePath('v2_card.png'), 'card');
    expect(res.outcome).toBe('imported');

    const char = await one(sql`select * from characters where id = ${res.entityId}`);
    expect(char!.name).toBe('Mira the Cartographer');
    expect(char!.has_avatar).toBe(true);
    expect(char!.original_ext).toBe('png');

    const lb = await one(sql`select * from lorebooks where character_id = ${res.entityId}`);
    expect(lb!.origin).toBe('embedded');
    expect(lb!.name).toBe('Eldoria Atlas');

    const entries = await all(
      sql`select * from lorebook_entries where lorebook_id = ${lb!.id} order by position_idx`,
    );
    expect(entries).toHaveLength(2);

    const keys = await all(
      sql`select ek.key from entry_keys ek
          join lorebook_entries le on le.id = ek.entry_id
          where le.lorebook_id = ${lb!.id} and ek.secondary = false
          order by lower(ek.key)`,
    );
    expect(keys.map((k) => k.key)).toEqual(['Eldoria', 'floating isles', 'Skyharbor']);

    // FTS: searchable in description and in greeting content
    const hit = await one(
      sql`select id from characters where search_tsv @@ to_tsquery('unaccent_simple', 'Eldoria') and id = ${res.entityId}`,
    );
    expect(hit).toBeDefined();
    const greetHit = await one(
      sql`select id from characters where search_tsv @@ to_tsquery('unaccent_simple', 'tripod') and id = ${res.entityId}`,
    );
    expect(greetHit).toBeDefined();

    // lorebook FTS too
    const lbHit = await one(
      sql`select id from lorebooks where search_tsv @@ to_tsquery('unaccent_simple', 'windstone') and id = ${lb!.id}`,
    );
    expect(lbHit).toBeDefined();
  });

  it('skips an unchanged file on re-import', async () => {
    expect((await importFile(deps, fixturePath('v2_card.png'), 'card')).outcome).toBe('skipped');
  });

  it('marks the same payload from a different file as duplicate', async () => {
    // v2_card.json carries the identical payload (different bytes/formatting)
    const res = await importFile(deps, fixturePath('v2_card.json'), 'card');
    expect(res.outcome).toBe('duplicate');
    expect(await one(sql`select count(*)::int n from characters`)).toMatchObject({ n: 1 });
  });

  it('updates in place when a watched file is edited', async () => {
    const p = path.join(tmp, 'editable_card.json');
    const card = JSON.parse((await readFixture('v2_card.json')).toString('utf8')) as Record<
      string,
      Record<string, unknown>
    >;
    card.data!.name = 'Mira, Revised';
    card.data!.description = 'Now charting the sunken isles of Pelagia.';
    card.data!.tags = ['Fantasy', 'Nautical'];
    writeFileSync(p, JSON.stringify(card));
    const first = await importFile(deps, p, 'card');
    expect(first.outcome).toBe('imported');

    card.data!.description = 'Now charting the obsidian trenches of Vhol.';
    writeFileSync(p, JSON.stringify(card));
    const second = await importFile(deps, p, 'card');
    expect(second.outcome).toBe('updated');
    expect(second.entityId).toBe(first.entityId);

    // FTS reflects the update: old term gone, new term found
    expect(await one(sql`select id from characters where search_tsv @@ to_tsquery('unaccent_simple', 'Pelagia')`)).toBeUndefined();
    expect(
      await one(sql`select id from characters where search_tsv @@ to_tsquery('unaccent_simple', 'Vhol')`),
    ).toMatchObject({ id: first.entityId });
  });

  it('quarantines malformed files without throwing', async () => {
    for (const f of ['not_a_png.png', 'bad_base64.png', 'no_chara_chunk.png'] as const) {
      const res = await importFile(deps, fixturePath('malformed', f), 'card');
      expect(res.outcome, f).toBe('quarantined');
    }
    const res = await importFile(deps, fixturePath('malformed', 'broken.json'), 'card');
    expect(res.outcome).toBe('quarantined');
    expect(res.error).toBeTruthy();

    // unchanged bytes are skipped even when quarantined (no re-quarantine churn) …
    expect(
      (await importFile(deps, fixturePath('malformed', 'broken.json'), 'card')).outcome,
    ).toBe('skipped');
    // … unless forced (quarantine-retry endpoint)
    expect(
      (
        await importFile(deps, fixturePath('malformed', 'broken.json'), 'card', {
          force: true,
        })
      ).outcome,
    ).toBe('quarantined');

    const quarantined = readdirSync(storage.quarantineDir);
    expect(quarantined.length).toBeGreaterThanOrEqual(4);

    const logged = await one(sql`select count(*)::int n from import_log where action = 'quarantined'`);
    expect(logged!.n).toBeGreaterThanOrEqual(4);
  });

  it('retries young files instead of quarantining when grace is set', async () => {
    const p = path.join(tmp, 'half_copied.json');
    writeFileSync(p, '{ "name": "Trunca'); // freshly written → mtime is now
    const res = await importFile(deps, p, 'card', { youngFileGraceMs: 60_000 });
    expect(res.outcome).toBe('retry');
  });

  it('stores originals content-addressed and retrievable', async () => {
    const row = await one(
      sql`select file_hash from import_files where path = ${fixturePath('v2_card.png')}`,
    );
    const original = await readFixture('v2_card.png');
    const stored = readFileSync(storage.originalPath(row!.file_hash as string, 'png'));
    expect(stored.equals(original)).toBe(true);
  });
});

describe('importFile (lorebooks)', () => {
  it('imports standalone world-info', async () => {
    const res = await importFile(
      deps,
      fixturePath('worldinfo_standalone.json'),
      'lorebook',
    );
    expect(res.outcome).toBe('imported');
    const lb = await one(sql`select * from lorebooks where id = ${res.entityId}`);
    expect(lb!.origin).toBe('standalone');
    expect(lb!.character_id).toBeNull();
    expect(lb!.name).toBe('Astraea Codex');

    const hit = await one(
      sql`select id from lorebooks where search_tsv @@ to_tsquery('unaccent_simple', 'tyrannical')`,
    );
    expect(hit).toMatchObject({ id: res.entityId });
  });

  it('imports a character_book-format standalone file', async () => {
    const res = await importFile(deps, fixturePath('charbook_standalone.json'), 'lorebook');
    expect(res.outcome).toBe('imported');
  });

  it('quarantines a lorebook without entries', async () => {
    const res = await importFile(deps, fixturePath('malformed', 'wrong_schema.json'), 'lorebook');
    expect(res.outcome).toBe('quarantined');
  });
});

describe('deletion semantics', () => {
  it('keeps the entity when the watched file is removed', async () => {
    const before = await one(sql`select count(*)::int n from characters`);
    await markFileRemoved(repo, fixturePath('v2_card.png'), 'card');
    const after = await one(sql`select count(*)::int n from characters`);
    expect(after!.n).toBe(before!.n);
    const fileRow = await one(
      sql`select status from import_files where path = ${fixturePath('v2_card.png')}`,
    );
    expect(fileRow!.status).toBe('deleted');
  });

  it('cascades embedded lorebooks and FTS columns on character delete', async () => {
    const charRow = await one(sql`select id from characters where name like 'Mira the%'`);
    const charId = charRow!.id as number;
    const lbRow = await one(sql`select id from lorebooks where character_id = ${charId}`);
    const lbId = lbRow!.id as number;
    await repo.deleteCharacter(charId);
    expect(await one(sql`select id from lorebooks where id = ${lbId}`)).toBeUndefined();
    // tsvector column lives on the row; deleting the row removes it entirely.
    expect(await one(sql`select id from characters where id = ${charId}`)).toBeUndefined();
    expect(await one(sql`select id from lorebooks where id = ${lbId}`)).toBeUndefined();
  });
});