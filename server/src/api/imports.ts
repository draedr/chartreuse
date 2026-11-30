import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { Hono } from 'hono';
import { z } from 'zod';
import { and, desc, eq, sql } from 'drizzle-orm';
import type {
  ImportLogRow,
  ImportUploadResult,
  Paginated,
  QuarantineRow,
} from '@chartreuse/shared';
import type { AppContext } from '../context.js';

const MAX_CARD_BYTES = 20 * 1024 * 1024;
const MAX_UPLOAD_FILES = 200;

const listSchema = z.object({
  status: z
    .enum(['imported', 'updated', 'duplicate', 'quarantined', 'removed', 'error'])
    .optional(),
  kind: z.enum(['card', 'lorebook']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

const quarantineSchema = z.object({
  kind: z.enum(['card', 'lorebook']).optional(),
});

export function importsRoutes(ctx: AppContext): Hono {
  const { db } = ctx;
  const app = new Hono();

  app.get('/', async (c) => {
    const parsed = listSchema.safeParse(c.req.query());
    if (!parsed.success) {
      return c.json({ error: 'invalid query', issues: parsed.error.issues }, 400);
    }
    const p = parsed.data;
    const filters = [sql`true`];
    if (p.status) filters.push(eq(db.schema.importLog.action, p.status));
    if (p.kind) filters.push(eq(db.schema.importLog.kind, p.kind));
    const where = and(...filters);

    const totalRow = await db.db
      .select({ n: sql<number>`count(*)::int` })
      .from(db.schema.importLog)
      .where(where);
    const rows = await db.db
      .select({
        id: db.schema.importLog.id,
        at: db.schema.importLog.at,
        path: db.schema.importLog.path,
        kind: db.schema.importLog.kind,
        action: db.schema.importLog.action,
        detail: db.schema.importLog.detail,
        entity_type: db.schema.importLog.entityType,
        entity_id: db.schema.importLog.entityId,
      })
      .from(db.schema.importLog)
      .where(where)
      .orderBy(desc(db.schema.importLog.id))
      .limit(p.limit)
      .offset((p.page - 1) * p.limit);

    const body: Paginated<ImportLogRow> = {
      items: rows.map((r) => ({
        id: r.id,
        at: r.at as unknown as string,
        path: r.path,
        kind: r.kind as 'card' | 'lorebook',
        action: r.action as ImportLogRow['action'],
        detail: r.detail,
        entityType: r.entity_type as 'character' | 'lorebook' | null,
        entityId: r.entity_id,
      })),
      total: totalRow[0]?.n ?? 0,
      page: p.page,
      limit: p.limit,
    };
    return c.json(body);
  });

  app.get('/status', (c) => {
    const idle = { active: false, total: 0, processed: 0, watching: false };
    return c.json(ctx.getImportStatus?.() ?? { card: idle, lorebook: idle });
  });

  // Frontend card upload: each file is saved into the watched cards folder and
  // imported. Byte-identical files are skipped; everything else is a new card.
  app.post('/upload', async (c) => {
    if (!ctx.importUploadedCard) return c.json({ error: 'importer not running' }, 503);

    let body: Record<string, string | File | (string | File)[]>;
    try {
      body = await c.req.parseBody({ all: true });
    } catch {
      return c.json({ error: 'expected multipart form-data' }, 400);
    }
    const raw = body['file'] ?? body['files'];
    const files = (Array.isArray(raw) ? raw : [raw]).filter(
      (f): f is File => f instanceof File,
    );
    if (files.length === 0) return c.json({ error: 'no files provided' }, 400);
    if (files.length > MAX_UPLOAD_FILES) {
      return c.json({ error: `too many files (max ${MAX_UPLOAD_FILES})` }, 400);
    }

    const results: ImportUploadResult[] = [];
    for (const file of files) {
      const filename = file.name && file.name.trim() ? file.name : 'card.png';
      if (file.size > MAX_CARD_BYTES) {
        results.push({ filename, outcome: 'error', error: 'file too large (max 20 MB)' });
        continue;
      }
      const bytes = Buffer.from(await file.arrayBuffer());
      const res = await ctx.importUploadedCard(filename, bytes);
      const outcome: ImportUploadResult['outcome'] =
        res.outcome === 'imported' || res.outcome === 'updated'
          ? 'imported'
          : res.outcome === 'duplicate'
            ? 'duplicate'
            : res.outcome === 'quarantined'
              ? 'quarantined'
              : 'error';
      results.push({
        filename,
        outcome,
        characterId: res.entityId,
        error: res.error,
      });
    }
    return c.json({ results });
  });

  app.post('/rescan', (c) => {
    if (!ctx.requestRescan) return c.json({ error: 'watcher not running' }, 503);
    ctx.requestRescan();
    return c.json({ ok: true }, 202);
  });

  app.get('/quarantine', async (c) => {
    const parsed = quarantineSchema.safeParse(c.req.query());
    if (!parsed.success) {
      return c.json({ error: 'invalid query', issues: parsed.error.issues }, 400);
    }
    const kind = parsed.data.kind;
    const rows = await db.db
      .select({
        id: db.schema.importFiles.id,
        path: db.schema.importFiles.path,
        kind: db.schema.importFiles.kind,
        error: db.schema.importFiles.error,
        last_processed_at: db.schema.importFiles.lastProcessedAt,
      })
      .from(db.schema.importFiles)
      .where(
        and(
          eq(db.schema.importFiles.status, 'quarantined'),
          ...(kind ? [eq(db.schema.importFiles.kind, kind)] : []),
        ),
      )
      .orderBy(desc(db.schema.importFiles.lastProcessedAt));
    const body: QuarantineRow[] = rows.map((r) => ({
      id: r.id,
      path: r.path,
      kind: r.kind as 'card' | 'lorebook',
      error: r.error,
      lastProcessedAt: r.last_processed_at as unknown as string,
    }));
    return c.json(body);
  });

  app.post('/quarantine/:id/retry', async (c) => {
    const id = Number(c.req.param('id'));
    const rows = await db.db
      .select({ path: db.schema.importFiles.path, kind: db.schema.importFiles.kind })
      .from(db.schema.importFiles)
      .where(and(eq(db.schema.importFiles.id, id), eq(db.schema.importFiles.status, 'quarantined')));
    const row = rows[0] as { path: string; kind: 'card' | 'lorebook' } | undefined;
    if (!row) return c.json({ error: 'not found' }, 404);
    if (!existsSync(row.path)) {
      return c.json({ error: 'source file no longer exists' }, 410);
    }
    if (!ctx.enqueueImport) return c.json({ error: 'importer not running' }, 503);
    ctx.enqueueImport(row.path, row.kind, true); // force: bytes are unchanged by definition
    return c.json({ ok: true }, 202);
  });

  return app;
}