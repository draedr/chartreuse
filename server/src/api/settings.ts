import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { Hono } from 'hono';
import { z } from 'zod';
import { asc, desc, eq, sql } from 'drizzle-orm';
import { validate as validateCronExpr } from 'node-cron';
import type { Settings, TagCount } from '@chartreuse/shared';
import { saveSetting } from '../config.js';
import type { AppContext } from '../context.js';

const putSchema = z
  .object({
    watchCardsDir: z.string().min(1).optional(),
    watchLorebooksDir: z.string().min(1).optional(),
    scanCronCards: z.string().min(1).optional(),
    scanCronLorebooks: z.string().min(1).optional(),
    renderHtml: z.boolean().optional(),
  })
  .refine((b) => Object.keys(b).length > 0, { message: 'no settings provided' });

async function currentSettings(ctx: AppContext): Promise<Settings> {
  const { db, config } = ctx;
  const count = async (query: ReturnType<typeof sql>) => {
    const res = await db.db.execute<{ n: number }>(sql`select count(*)::int as n from (${query}) t`);
    return Number(res.rows[0]?.n ?? 0);
  };
  return {
    watchCardsDir: config.watchCardsDir,
    watchLorebooksDir: config.watchLorebooksDir,
    scanCronCards: config.scanCronCards,
    scanCronLorebooks: config.scanCronLorebooks,
    renderHtml: config.renderHtml,
    counts: {
      characters: await count(sql`select id from characters`),
      lorebooks: await count(sql`select id from lorebooks`),
      quarantined: await count(
        sql`select id from import_files where status = 'quarantined'`,
      ),
    },
  };
}

export function settingsRoutes(ctx: AppContext): Hono {
  const app = new Hono();

  app.get('/settings', async (c) => c.json(await currentSettings(ctx)));

  app.put('/settings', async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'invalid JSON body' }, 400);
    }
    const parsed = putSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'invalid settings', issues: parsed.error.issues }, 400);
    }
    const p = parsed.data;
    // Only watcher-relevant changes trigger a (costly) watcher restart.
    let restartWatchers = false;

    for (const [field, key] of [
      ['watchCardsDir', 'watch_cards_dir'],
      ['watchLorebooksDir', 'watch_lorebooks_dir'],
    ] as const) {
      const value = p[field];
      if (value === undefined) continue;
      const abs = path.resolve(value);
      try {
        await mkdir(abs, { recursive: true });
      } catch (err) {
        return c.json(
          { error: `cannot create or access directory for ${field}: ${String(err)}` },
          400,
        );
      }
      await saveSetting(ctx.db, key, abs);
      ctx.config[field] = abs;
      restartWatchers = true;
    }
    for (const [field, key, validate] of [
      ['scanCronCards', 'scan_cron_cards', validateCron],
      ['scanCronLorebooks', 'scan_cron_lorebooks', validateCron],
    ] as const) {
      const value = p[field];
      if (value === undefined) continue;
      const err = validate(value);
      if (err) return c.json({ error: err }, 400);
      await saveSetting(ctx.db, key, value);
      ctx.config[field] = value;
      restartWatchers = true;
    }
    if (p.renderHtml !== undefined) {
      await saveSetting(ctx.db, 'render_html', String(p.renderHtml));
      ctx.config.renderHtml = p.renderHtml;
    }

    if (restartWatchers) await ctx.onSettingsChanged?.();
    return c.json(await currentSettings(ctx));
  });

  app.get('/tags', async (c) => {
    const rows = await ctx.db.db
      .select({
        name: ctx.db.schema.tags.name,
        count: sql<number>`count(${ctx.db.schema.characterTags.characterId})::int`,
      })
      .from(ctx.db.schema.tags)
      .innerJoin(
        ctx.db.schema.characterTags,
        eq(ctx.db.schema.characterTags.tagId, ctx.db.schema.tags.id),
      )
      .groupBy(ctx.db.schema.tags.id, ctx.db.schema.tags.name)
      .orderBy(desc(sql`count(${ctx.db.schema.characterTags.characterId})`), asc(sql`lower(${ctx.db.schema.tags.name})`));
    return c.json(rows as TagCount[]);
  });

  app.post('/admin/reindex', async (c) => {
    await ctx.repo.rebuildFts();
    return c.json({ ok: true }, 202);
  });

  return app;
}

function validateCron(expr: string): string | null {
  return validateCronExpr(expr) ? null : `invalid cron expression: ${expr}`;
}