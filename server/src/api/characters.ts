import { Hono } from 'hono';
import { z } from 'zod';
import { and, asc, desc, eq, gte, lte, sql } from 'drizzle-orm';
import type { Paginated, CharacterSummary } from '@chartreuse/shared';
import type { AppContext } from '../context.js';
import {
  buildTsQuery,
  scopeFields,
  CHARACTER_FTS_COLUMNS,
  CHARACTER_RANK_WEIGHTS,
  FTS_CONFIG,
} from '../search/ftsQuery.js';
import { toCharacterDetail, toCharacterSummary } from './serialize.js';

const listQuerySchema = z.object({
  q: z.string().optional(),
  fields: z.string().optional(),
  tags: z.string().optional(),
  exclude_tags: z.string().optional(),
  tags_mode: z.enum(['all', 'any']).default('all'),
  creator: z.string().optional(),
  has_lorebook: z.enum(['true', 'false']).optional(),
  spec: z.enum(['chara_card_v2', 'chara_card_v3']).optional(),
  min_length: z.coerce.number().int().min(0).optional(),
  max_length: z.coerce.number().int().min(0).optional(),
  sort: z.enum(['name', 'created_at', 'updated_at', 'text_length', 'relevance']).optional(),
  order: z.enum(['asc', 'desc']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(24),
});

const csv = (s: string | undefined): string[] =>
  (s ?? '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);

export function charactersRoutes(ctx: AppContext): Hono {
  const { db } = ctx;
  const app = new Hono();
  const ch = db.schema.characters;

  app.get('/', async (c) => {
    const parsed = listQuerySchema.safeParse(c.req.query());
    if (!parsed.success) {
      return c.json({ error: 'invalid query', issues: parsed.error.issues }, 400);
    }
    const p = parsed.data;
    const tags = csv(p.tags);
    const match = p.q ? buildTsQuery(p.q) : null;
    // Field scoping: restrict the tsquery to the selected tsvector columns.
    const scoped = p.q ? scopeFields(csv(p.fields), CHARACTER_FTS_COLUMNS) : null;

    const filters = [sql`true`];
    if (match) {
      if (scoped) {
        filters.push(
          sql`(${sql.raw(
            scoped.map((col) => characterColumnExpr(col)).join(' || '),
          )}) @@ to_tsquery(${FTS_CONFIG}, ${match})`,
        );
      } else {
        filters.push(sql`${ch.searchTsv} @@ to_tsquery(${FTS_CONFIG}, ${match})`);
      }
    }
    if (tags.length > 0) {
      const names = sql.join(tags.map((t) => sql`lower(${t})`), sql`, `);
      if (p.tags_mode === 'any') {
        filters.push(
          sql`${ch.id} in (
            select ct.character_id from character_tags ct
            join tags t on t.id = ct.tag_id
            where lower(t.name) in (${names}))`,
        );
      } else {
        filters.push(
          sql`${ch.id} in (
            select ct.character_id from character_tags ct
            join tags t on t.id = ct.tag_id
            where lower(t.name) in (${names})
            group by ct.character_id
            having count(distinct t.id) = ${tags.length})`,
        );
      }
    }
    const excludeTags = csv(p.exclude_tags);
    if (excludeTags.length > 0) {
      const names = sql.join(excludeTags.map((t) => sql`lower(${t})`), sql`, `);
      filters.push(
        sql`${ch.id} not in (
          select ct.character_id from character_tags ct
          join tags t on t.id = ct.tag_id
          where lower(t.name) in (${names}))`,
      );
    }
    if (p.min_length !== undefined) filters.push(gte(ch.textLength, p.min_length));
    if (p.max_length !== undefined) filters.push(lte(ch.textLength, p.max_length));
    if (p.creator) filters.push(sql`lower(${ch.creator}) = lower(${p.creator})`);
    if (p.spec) filters.push(eq(ch.spec, p.spec));
    if (p.has_lorebook) {
      filters.push(
        p.has_lorebook === 'true'
          ? sql`exists (select 1 from lorebooks lb where lb.character_id = ${ch.id})`
          : sql`not exists (select 1 from lorebooks lb where lb.character_id = ${ch.id})`,
      );
    }

    const where = and(...filters);

    const sortKey = p.sort ?? (match ? 'relevance' : 'updated_at');
    // ts_rank_cd is higher-is-better (unlike FTS5's bm25), so relevance
    // defaults to desc; name keeps asc.
    const order =
      p.order ?? (sortKey === 'name' ? 'asc' : sortKey === 'relevance' ? 'desc' : 'desc');

    const headline =
      match !== null
        ? sql<string>`ts_headline(
            ${FTS_CONFIG},
            coalesce(${ch.description}, '') || ' ' || coalesce(${ch.personality}, '')
              || ' ' || coalesce(${ch.scenario}, '') || ' ' || coalesce(${ch.firstMes}, '')
              || ' ' || coalesce(${ch.mesExample}, '') || ' ' || coalesce(${ch.creatorNotes}, '')
              || ' ' || coalesce(${ch.systemPrompt}, '')
              || ' ' || coalesce(${ch.postHistoryInstructions}, '')
              || ' ' || coalesce(${ch.name}, '') || ' ' || coalesce(${ch.creator}, '')
              || ' ' || coalesce((select string_agg(g.content, ' ') from alternate_greetings g
                                  where g.character_id = ${ch.id}), ''),
            to_tsquery(${FTS_CONFIG}, ${match}),
            'StartSel=\\x01,StopSel=\\x02,MaxWords=18,MinWords=8,ShortWord=2,MaxFragments=2,FragmentDelimiter=…'
          )`
        : sql<string>`''`;

    const rank =
      match !== null
        ? sql`ts_rank_cd(${sql.raw(`ARRAY[${CHARACTER_RANK_WEIGHTS.join(',')}]::float4[]`)},
             coalesce(${ch.searchTsv}, to_tsvector('unaccent_simple', '')),
             to_tsquery(${FTS_CONFIG}, ${match}), 32)`
        : null;

    const orderBy: ReturnType<typeof asc>[] =
      sortKey === 'relevance' && rank
        ? [order === 'asc' ? asc(rank) : desc(rank)]
        : sortKey === 'created_at' || sortKey === 'updated_at' || sortKey === 'text_length'
          ? [
              order === 'asc'
                ? asc(ch[sortKey === 'created_at' ? 'createdAt' : sortKey === 'updated_at' ? 'updatedAt' : 'textLength'])
                : desc(ch[sortKey === 'created_at' ? 'createdAt' : sortKey === 'updated_at' ? 'updatedAt' : 'textLength']),
              asc(ch.id),
            ]
          : [
              order === 'asc'
                ? asc(sql`lower(${ch.name})`)
                : desc(sql`lower(${ch.name})`),
              asc(ch.id),
            ];

    const totalRow = await db.db
      .select({ n: sql<number>`count(*)::int` })
      .from(ch)
      .where(where);
    const total = totalRow[0]?.n ?? 0;

    const rows = await db.db
      .select({
        id: ch.id,
        name: ch.name,
        creator: ch.creator,
        spec: ch.spec,
        has_avatar: ch.hasAvatar,
        created_at: ch.createdAt,
        updated_at: ch.updatedAt,
        text_length: ch.textLength,
        has_lorebook: sql<boolean>`exists (select 1 from lorebooks lb where lb.character_id = ${ch.id})`,
        snip: headline,
      })
      .from(ch)
      .where(where)
      .orderBy(...orderBy)
      .limit(p.limit)
      .offset((p.page - 1) * p.limit);

    const tagsByCharacter = await fetchTags(ctx, rows.map((r) => r.id));
    const body: Paginated<CharacterSummary> = {
      items: rows.map((r) => toCharacterSummary(r, tagsByCharacter.get(r.id) ?? [])),
      total,
      page: p.page,
      limit: p.limit,
    };
    return c.json(body);
  });

  app.get('/:id', async (c) => {
    const id = Number(c.req.param('id'));
    const rows = await db.db.select().from(ch).where(eq(ch.id, id));
    const row = rows[0];
    if (!row) return c.json({ error: 'not found' }, 404);

    const tags = (
      await db.db
        .select({ name: db.schema.tags.name })
        .from(db.schema.characterTags)
        .innerJoin(db.schema.tags, eq(db.schema.tags.id, db.schema.characterTags.tagId))
        .where(eq(db.schema.characterTags.characterId, id))
        .orderBy(sql`lower(${db.schema.tags.name})`)
    ).map((t) => t.name);

    const greetings = (
      await db.db
        .select({ content: db.schema.alternateGreetings.content })
        .from(db.schema.alternateGreetings)
        .where(eq(db.schema.alternateGreetings.characterId, id))
        .orderBy(asc(db.schema.alternateGreetings.position))
    ).map((g) => g.content);

    const lorebookRows = await db.db
      .select({
        id: db.schema.lorebooks.id,
        name: db.schema.lorebooks.name,
        origin: db.schema.lorebooks.origin,
        entry_count: sql<number>`(select count(*)::int from lorebook_entries le where le.lorebook_id = ${db.schema.lorebooks.id})`,
      })
      .from(db.schema.lorebooks)
      .where(eq(db.schema.lorebooks.characterId, id))
      .orderBy(asc(db.schema.lorebooks.id));
    const lorebooks = lorebookRows.map((r) => ({
      id: r.id,
      name: r.name,
      origin: r.origin as 'embedded' | 'standalone',
      entry_count: r.entry_count,
    }));

    const personaRows = await db.db
      .select({
        id: db.schema.personas.id,
        name: db.schema.personas.name,
        has_avatar: db.schema.personas.hasAvatar,
        group_name: db.schema.personaGroups.name,
        group_color: db.schema.personaGroups.color,
      })
      .from(db.schema.personaCharacters)
      .innerJoin(db.schema.personas, eq(db.schema.personas.id, db.schema.personaCharacters.personaId))
      .leftJoin(db.schema.personaGroups, eq(db.schema.personaGroups.id, db.schema.personas.groupId))
      .where(eq(db.schema.personaCharacters.characterId, id))
      .orderBy(sql`lower(${db.schema.personas.name})`);
    const personas = personaRows.map((r) => ({
      id: r.id,
      name: r.name,
      has_avatar: r.has_avatar ? 1 : 0,
      group_name: r.group_name,
      group_color: r.group_color,
    }));

    return c.json(toCharacterDetail(row, tags, greetings, lorebooks, personas));
  });

  /** The card's original payload, for in-app inspection (export downloads the file). */
  app.get('/:id/raw', async (c) => {
    const rows = await db.db
      .select({ raw_json: ch.rawJson })
      .from(ch)
      .where(eq(ch.id, Number(c.req.param('id'))));
    if (!rows[0]) return c.json({ error: 'not found' }, 404);
    return c.body(rows[0].raw_json, 200, { 'Content-Type': 'application/json' });
  });

  app.delete('/:id', async (c) => {
    const id = Number(c.req.param('id'));
    // Capture chat ids before the row cascade so we can drop their files too.
    const chatIds = (
      await db.db
        .select({ id: db.schema.chats.id })
        .from(db.schema.chats)
        .where(eq(db.schema.chats.characterId, id))
    ).map((r) => r.id);
    const deleted = await ctx.repo.transaction(() => ctx.repo.deleteCharacter(id));
    if (!deleted) return c.json({ error: 'not found' }, 404);
    await ctx.storage.removeAvatar(id);
    for (const chatId of chatIds) await ctx.storage.removeChat(chatId);
    return c.json({ ok: true });
  });

  return app;
}

/** tsvector column expression for a scoped character field (raw SQL: the
 *  table alias is the unquoted `characters` table). */
function characterColumnExpr(col: string): string {
  switch (col) {
    case 'name':
      return `setweight(to_tsvector('unaccent_simple', coalesce(characters.name, '')), 'A')`;
    case 'creator':
      return `setweight(to_tsvector('unaccent_simple', coalesce(characters.creator, '')), 'B')`;
    case 'tags':
      return `setweight(to_tsvector('unaccent_simple', coalesce((select string_agg(t.name, ' ')
            from character_tags ct join tags t on t.id = ct.tag_id
            where ct.character_id = characters.id), '')), 'A')`;
    case 'alternate_greetings':
      return `setweight(to_tsvector('unaccent_simple', coalesce((select string_agg(g.content, E'\\n')
            from alternate_greetings g where g.character_id = characters.id), '')), 'D')`;
    default:
      return `to_tsvector('unaccent_simple', coalesce(characters.${col}, ''))`;
  }
}

export async function fetchTags(ctx: AppContext, ids: number[]): Promise<Map<number, string[]>> {
  const map = new Map<number, string[]>();
  if (ids.length === 0) return map;
  const rows = await ctx.db.db
    .select({ character_id: ctx.db.schema.characterTags.characterId, name: ctx.db.schema.tags.name })
    .from(ctx.db.schema.characterTags)
    .innerJoin(ctx.db.schema.tags, eq(ctx.db.schema.tags.id, ctx.db.schema.characterTags.tagId))
    .where(
      sql`${ctx.db.schema.characterTags.characterId} in (${sql.join(
        ids.map((i) => sql`${i}`),
        sql`, `,
      )})`,
    )
    .orderBy(sql`lower(${ctx.db.schema.tags.name})`);
  for (const r of rows) {
    const list = map.get(r.character_id);
    if (list) list.push(r.name);
    else map.set(r.character_id, [r.name]);
  }
  return map;
}