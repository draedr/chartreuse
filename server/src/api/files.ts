import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { Hono } from 'hono';
import { eq } from 'drizzle-orm';
import type { AppContext } from '../context.js';
import { buildWorldInfoExport } from '../importer/exportWorldInfo.js';
import { asc } from 'drizzle-orm';

function attachmentHeaders(filename: string, contentType: string): Record<string, string> {
  // Header values are Latin-1 (ByteString): the quoted filename must be ASCII,
  // so non-ASCII names (emoji, surrogate pairs) only ride in the UTF-8 filename*.
  // eslint-disable-next-line no-control-regex
  const ascii = filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return {
    'Content-Type': contentType,
    'Content-Disposition': `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
  };
}

/** Avatar + original-file download endpoints, mounted under /api. */
export function filesRoutes(ctx: AppContext): Hono {
  const { db, storage } = ctx;
  const app = new Hono();
  const ch = db.schema.characters;

  app.get('/characters/:id/avatar', async (c) => {
    const id = Number(c.req.param('id'));
    const rows = await db.db
      .select({ has_avatar: ch.hasAvatar })
      .from(ch)
      .where(eq(ch.id, id));
    if (!rows[0]?.has_avatar) return c.json({ error: 'no avatar' }, 404);
    const p = storage.avatarPath(id);
    if (!existsSync(p)) return c.json({ error: 'no avatar' }, 404);
    return c.body(new Uint8Array(await readFile(p)), 200, {
      'Content-Type': 'image/png',
      'Cache-Control': 'private, max-age=86400',
    });
  });

  app.get('/characters/:id/export', async (c) => {
    const id = Number(c.req.param('id'));
    const rows = await db.db
      .select({
        original_hash: ch.originalHash,
        original_ext: ch.originalExt,
        original_filename: ch.originalFilename,
      })
      .from(ch)
      .where(eq(ch.id, id));
    const row = rows[0];
    if (!row) return c.json({ error: 'not found' }, 404);
    const p = storage.originalPath(row.original_hash, row.original_ext as 'png' | 'json');
    if (!existsSync(p)) return c.json({ error: 'original file missing from storage' }, 410);
    const contentType = row.original_ext === 'png' ? 'image/png' : 'application/json';
    return c.body(
      new Uint8Array(await readFile(p)),
      200,
      attachmentHeaders(row.original_filename, contentType),
    );
  });

  app.get('/lorebooks/:id/export', async (c) => {
    const id = Number(c.req.param('id'));
    const lbRows = await db.db.select().from(db.schema.lorebooks).where(eq(db.schema.lorebooks.id, id));
    const row = lbRows[0];
    if (!row) return c.json({ error: 'not found' }, 404);

    // Standalone books export their byte-identical original file.
    if (row.origin === 'standalone' && row.originalHash) {
      const p = storage.originalPath(row.originalHash, 'json');
      if (existsSync(p)) {
        return c.body(
          new Uint8Array(await readFile(p)),
          200,
          attachmentHeaders(row.originalFilename ?? `${row.name}.json`, 'application/json'),
        );
      }
    }

    // Embedded books (or missing originals) export as converted world-info JSON.
    const entries = await db.db
      .select()
      .from(db.schema.lorebookEntries)
      .where(eq(db.schema.lorebookEntries.lorebookId, id))
      .orderBy(asc(db.schema.lorebookEntries.positionIdx));
    const doc = buildWorldInfoExport(row, entries);
    return c.body(
      JSON.stringify(doc, null, 2),
      200,
      attachmentHeaders(`${row.name}.json`, 'application/json'),
    );
  });

  return app;
}