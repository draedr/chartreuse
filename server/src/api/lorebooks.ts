import { Hono } from 'hono';
import { z } from 'zod';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import type { Paginated, LorebookSummary } from '@chartreuse/shared';
import type { AppContext } from '../context.js';
import {
  buildTsQuery,
  scopeFields,
  LOREBOOK_FTS_COLUMNS,
  LOREBOOK_RANK_WEIGHTS,
  FTS_CONFIG,
} from '../search/ftsQuery.js';
import { toLorebookDetail, toLorebookSummary } from './serialize.js';

const listQuerySchema = z.object({
  q: z.string().optional(),
  fields: z.string().optional(),
  origin: z.enum(['embedded', 'standalone']).optional(),
  character_id: z.coerce.number().int().optional(),
  key: z.string().optional(),
  sort: z
    .enum(['name', 'created_at', 'updated_at', 'entry_count', 'text_length', 'relevance'])
    .optional(),
  order: z.enum(['asc', 'desc']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(24),
});

const csv = (s: string | undefined): string[] =>
  (s ?? '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);

export function lorebooksRoutes(ctx: AppContext): Hono {
  const { db } = ctx;
  const app = new Hono();
  const lb = db.schema.lorebooks;
  const ch = db.schema.characters;

  app.get('/', async (c) => {
    const parsed = listQuerySchema.safeParse(c.req.query());
    if (!parsed.success) {
      return c.json({ error: 'invalid query', issues: parsed.error.issues }, 400);
    }
    const p = parsed.data;
    const match = p.q ? buildTsQuery(p.q) : null;
    const scoped = p.q ? scopeFields(csv(p.fields), LOREBOOK_FTS_COLUMNS) : null;

    const filters = [sql`true`];
    if (match) {
      if (scoped) {
        filters.push(
          sql`(${sql.raw(
            scoped.map((col) => lorebookColumnExpr(col)).join(' || '),
          )}) @@ to_tsquery(${FTS_CONFIG}, ${match})`,
        );
      } else {
        filters.push(sql`${lb.searchTsv} @@ to_tsquery(${FTS_CONFIG}, ${match})`);
      }
    }
    if (p.origin) filters.push(eq(lb.origin, p.origin));
    if (p.character_id !== undefined) filters.push(eq(lb.characterId, p.character_id));
    if (p.key) {
      filters.push(
        sql`${lb.id} in (
          select le.lorebook_id from lorebook_entries le
          join entry_keys ek on ek.entry_id = le.id
          where lower(ek.key) = lower(${p.key}))`,
      );
    }
    const where = and(...filters);

    const sortKey = p.sort ?? (match ? 'relevance' : 'name');
    const order = p.order ?? (sortKey === 'name' ? 'asc' : 'desc');

    const entryCount = sql<number>`(select count(*)::int from lorebook_entries le where le.lorebook_id = "lorebooks"."id")`;
    const textLength = sql<number>`(select coalesce(sum(length(le.content)), 0)::int from lorebook_entries le where le.lorebook_id = "lorebooks"."id")`;

    const rank =
      match !== null
        ? sql`ts_rank_cd(${sql.raw(`ARRAY[${LOREBOOK_RANK_WEIGHTS.join(',')}]::float4[]`)},
             coalesce(${lb.searchTsv}, to_tsvector('unaccent_simple', '')),
             to_tsquery(${FTS_CONFIG}, ${match}), 32)`
        : null;

    const headline =
      match !== null
        ? sql<string>`ts_headline(
            ${FTS_CONFIG},
            coalesce(${lb.name}, '') || ' ' || coalesce(${lb.description}, '')
              || ' ' || coalesce((select string_agg(ek.key, ' ')
                  from entry_keys ek join lorebook_entries le2 on le2.id = ek.entry_id
                  where le2.lorebook_id = ${lb.id}), '')
              || ' ' || coalesce((select string_agg(le3.content, ' ') from lorebook_entries le3
                  where le3.lorebook_id = ${lb.id}), '')
              || ' ' || coalesce((select string_agg(le4.comment, ' ') from lorebook_entries le4
                  where le4.lorebook_id = ${lb.id}), ''),
            to_tsquery(${FTS_CONFIG}, ${match}),
            'StartSel=\\x01,StopSel=\\x02,MaxWords=18,MinWords=8,ShortWord=2,MaxFragments=2,FragmentDelimiter=…'
          )`
        : sql<string>`''`;

    const orderBy: ReturnType<typeof asc>[] =
      sortKey === 'relevance' && rank
        ? [order === 'asc' ? asc(rank) : desc(rank)]
        : sortKey === 'entry_count'
          ? [order === 'asc' ? asc(entryCount) : desc(entryCount), asc(lb.id)]
          : sortKey === 'text_length'
            ? [order === 'asc' ? asc(textLength) : desc(textLength), asc(lb.id)]
            : sortKey === 'created_at' || sortKey === 'updated_at'
              ? [
                  order === 'asc'
                    ? asc(lb[sortKey === 'created_at' ? 'createdAt' : 'updatedAt'])
                    : desc(lb[sortKey === 'created_at' ? 'createdAt' : 'updatedAt']),
                  asc(lb.id),
                ]
              : [
                  order === 'asc'
                    ? asc(sql`lower(${lb.name})`)
                    : desc(sql`lower(${lb.name})`),
                  asc(lb.id),
                ];

    const totalRow = await db.db
      .select({ n: sql<number>`count(*)::int` })
      .from(lb)
      .where(where);
    const total = totalRow[0]?.n ?? 0;

    const rows = await db.db
      .select({
        id: lb.id,
        name: lb.name,
        origin: lb.origin,
        character_id: lb.characterId,
        created_at: lb.createdAt,
        updated_at: lb.updatedAt,
        character_name: ch.name,
        entry_count: entryCount,
        text_length: textLength,
        snip: headline,
      })
      .from(lb)
      .leftJoin(ch, eq(ch.id, lb.characterId))
      .where(where)
      .orderBy(...orderBy)
      .limit(p.limit)
      .offset((p.page - 1) * p.limit);

    const body: Paginated<LorebookSummary> = {
      items: rows.map((r) => toLorebookSummary(r)),
      total,
      page: p.page,
      limit: p.limit,
    };
    return c.json(body);
  });

  app.get('/:id', async (c) => {
    const id = Number(c.req.param('id'));
    const rows = await db.db
      .select({
        lorebook: lb,
        character_name: ch.name,
      })
      .from(lb)
      .leftJoin(ch, eq(ch.id, lb.characterId))
      .where(eq(lb.id, id));
    const row = rows[0];
    if (!row) return c.json({ error: 'not found' }, 404);

    const entries = await db.db
      .select()
      .from(db.schema.lorebookEntries)
      .where(eq(db.schema.lorebookEntries.lorebookId, id))
      .orderBy(asc(db.schema.lorebookEntries.positionIdx));
    return c.json(
      toLorebookDetail(
        { ...row.lorebook, character_name: row.character_name ?? null },
        entries,
      ),
    );
  });

  app.delete('/:id', async (c) => {
    const id = Number(c.req.param('id'));
    const rows = await db.db
      .select({ origin: lb.origin })
      .from(lb)
      .where(eq(lb.id, id));
    if (!rows[0]) return c.json({ error: 'not found' }, 404);
    if (rows[0].origin === 'embedded') {
      return c.json(
        { error: 'embedded lorebooks belong to their character; delete the character instead' },
        409,
      );
    }
    await ctx.repo.transaction(() => ctx.repo.deleteLorebook(id));
    return c.json({ ok: true });
  });

  return app;
}

/** tsvector column expression for a scoped lorebook field (raw SQL). */
function lorebookColumnExpr(col: string): string {
  switch (col) {
    case 'entry_keys':
      return `setweight(to_tsvector('unaccent_simple', coalesce((select string_agg(ek.key, ' ')
            from entry_keys ek join lorebook_entries le on le.id = ek.entry_id
            where le.lorebook_id = lorebooks.id), '')), 'A')`;
    case 'entry_content':
      return `setweight(to_tsvector('unaccent_simple', coalesce((select string_agg(le.content, E'\\n')
            from lorebook_entries le where le.lorebook_id = lorebooks.id), '')), 'D')`;
    case 'entry_comments':
      return `setweight(to_tsvector('unaccent_simple', coalesce((select string_agg(le.comment, E'\\n')
            from lorebook_entries le where le.lorebook_id = lorebooks.id), '')), 'D')`;
    case 'name':
      return `setweight(to_tsvector('unaccent_simple', coalesce(lorebooks.name, '')), 'A')`;
    default:
      return `to_tsvector('unaccent_simple', coalesce(lorebooks.${col}, ''))`;
  }
}