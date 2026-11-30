import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { Hono } from 'hono';
import { z } from 'zod';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import type { Paginated, PersonaSummary } from '@chartreuse/shared';
import type { AppContext } from '../context.js';
import { toPersonaDetail, toPersonaGroupWithCount, toPersonaSummary } from './serialize.js';

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const MAX_AVATAR_BYTES = 10 * 1024 * 1024;

const hexColor = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, 'color must be #rrggbb')
  .transform((s) => s.toLowerCase());

const listQuerySchema = z.object({
  q: z.string().optional(),
  group_id: z.coerce.number().int().optional(),
  sort: z.enum(['name', 'created_at', 'updated_at']).default('name'),
  order: z.enum(['asc', 'desc']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(24),
});

const createSchema = z.object({
  name: z.string().trim().min(1).max(500),
  subtitle: z.string().trim().max(500).default(''),
  description: z.string().max(500_000).default(''),
  groupId: z.number().int().nullable().optional(),
  characterIds: z.array(z.number().int()).max(500).optional(),
});

// PUT: all optional; groupId null clears, undefined leaves unchanged.
const updateSchema = createSchema.partial().refine((b) => Object.keys(b).length > 0, {
  message: 'no fields provided',
});

const groupCreateSchema = z.object({
  name: z.string().trim().min(1).max(200),
  color: hexColor,
});
const groupUpdateSchema = groupCreateSchema
  .partial()
  .refine((b) => Object.keys(b).length > 0, { message: 'no fields provided' });

function likePattern(q: string): string {
  return `%${q.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
}

export function personasRoutes(ctx: AppContext): Hono {
  const { db, repo, storage } = ctx;
  const app = new Hono();
  const p = db.schema.personas;

  const personaColumns = {
    id: p.id,
    name: p.name,
    subtitle: p.subtitle,
    description: p.description,
    has_avatar: p.hasAvatar,
    created_at: p.createdAt,
    updated_at: p.updatedAt,
    group_id: p.groupId,
    group_name: db.schema.personaGroups.name,
    group_color: db.schema.personaGroups.color,
    character_count: sql<number>`(select count(*)::int from persona_characters pc where pc.persona_id = ${p.id})`,
  };

  const getPersonaRow = async (id: number) => {
    const rows = await db.db
      .select(personaColumns)
      .from(p)
      .leftJoin(db.schema.personaGroups, eq(db.schema.personaGroups.id, p.groupId))
      .where(eq(p.id, id));
    return rows[0];
  };

  const getPersonaCharacters = async (id: number) =>
    (
      await db.db
        .select({
          id: db.schema.characters.id,
          name: db.schema.characters.name,
          has_avatar: db.schema.characters.hasAvatar,
        })
        .from(db.schema.personaCharacters)
        .innerJoin(db.schema.characters, eq(db.schema.characters.id, db.schema.personaCharacters.characterId))
        .where(eq(db.schema.personaCharacters.personaId, id))
        .orderBy(sql`lower(${db.schema.characters.name})`)
    ).map((r) => ({ id: r.id, name: r.name, has_avatar: r.has_avatar ? 1 : 0 }));

  const detailResponse = async (id: number) => {
    const row = await getPersonaRow(id);
    return row ? toPersonaDetail(row, await getPersonaCharacters(id)) : null;
  };

  /** Returns an error string, or null when all referenced ids are valid. */
  const validateRefs = async (
    groupId?: number | null,
    characterIds?: number[],
  ): Promise<string | null> => {
    if (groupId != null) {
      const g = await db.db
        .select({ id: db.schema.personaGroups.id })
        .from(db.schema.personaGroups)
        .where(eq(db.schema.personaGroups.id, groupId));
      if (!g[0]) return `unknown group id ${groupId}`;
    }
    if (characterIds && characterIds.length > 0) {
      const found = await db.db
        .select({ id: db.schema.characters.id })
        .from(db.schema.characters)
        .where(
          sql`${db.schema.characters.id} in (${sql.join(
            characterIds.map((id) => sql`${id}`),
            sql`, `,
          )})`,
        );
      const ok = new Set(found.map((r) => r.id));
      const missing = characterIds.filter((id) => !ok.has(id));
      if (missing.length > 0) return `unknown character id(s): ${missing.join(', ')}`;
    }
    return null;
  };

  app.get('/', async (c) => {
    const parsed = listQuerySchema.safeParse(c.req.query());
    if (!parsed.success) {
      return c.json({ error: 'invalid query', issues: parsed.error.issues }, 400);
    }
    const q = parsed.data;
    const filters = [sql`true`];
    if (q.q?.trim()) {
      const pattern = likePattern(q.q.trim());
      // ILIKE = case-insensitive LIKE (SQLite's LIKE was already CI).
      filters.push(
        sql`(${p.name} ilike ${pattern} escape '\\' or ${p.description} ilike ${pattern} escape '\\')`,
      );
    }
    if (q.group_id !== undefined) filters.push(eq(p.groupId, q.group_id));
    const where = and(...filters);

    const order = q.order ?? (q.sort === 'name' ? 'asc' : 'desc');
    const orderBy: ReturnType<typeof asc>[] =
      q.sort === 'name'
        ? [order === 'asc' ? asc(sql`lower(${p.name})`) : desc(sql`lower(${p.name})`), asc(p.id)]
        : [
            order === 'asc'
              ? asc(p[q.sort === 'created_at' ? 'createdAt' : 'updatedAt'])
              : desc(p[q.sort === 'created_at' ? 'createdAt' : 'updatedAt']),
            asc(p.id),
          ];

    const totalRow = await db.db
      .select({ n: sql<number>`count(*)::int` })
      .from(p)
      .where(where);
    const rows = await db.db
      .select(personaColumns)
      .from(p)
      .leftJoin(db.schema.personaGroups, eq(db.schema.personaGroups.id, p.groupId))
      .where(where)
      .orderBy(...orderBy)
      .limit(q.limit)
      .offset((q.page - 1) * q.limit);

    const body: Paginated<PersonaSummary> = {
      items: rows.map((row) => toPersonaSummary(row)),
      total: totalRow[0]?.n ?? 0,
      page: q.page,
      limit: q.limit,
    };
    return c.json(body);
  });

  app.post('/', async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'invalid JSON body' }, 400);
    }
    const parsed = createSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'invalid persona', issues: parsed.error.issues }, 400);
    }
    const d = parsed.data;
    const refError = await validateRefs(d.groupId, d.characterIds);
    if (refError) return c.json({ error: refError }, 400);

    const id = await repo.transaction(async () => {
      const newId = await repo.insertPersona({
        name: d.name,
        subtitle: d.subtitle,
        description: d.description,
        groupId: d.groupId ?? null,
      });
      if (d.characterIds) await repo.replacePersonaCharacters(newId, d.characterIds);
      return newId;
    });
    return c.json(await detailResponse(id), 201);
  });

  app.get('/:id', async (c) => {
    const detail = await detailResponse(Number(c.req.param('id')));
    return detail ? c.json(detail) : c.json({ error: 'not found' }, 404);
  });

  app.put('/:id', async (c) => {
    const id = Number(c.req.param('id'));
    const current = await getPersonaRow(id);
    if (!current) return c.json({ error: 'not found' }, 404);

    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'invalid JSON body' }, 400);
    }
    const parsed = updateSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'invalid persona', issues: parsed.error.issues }, 400);
    }
    const d = parsed.data;
    const refError = await validateRefs(d.groupId, d.characterIds);
    if (refError) return c.json({ error: refError }, 400);

    await repo.transaction(async () => {
      await repo.updatePersona(id, {
        name: d.name ?? (current.name as string),
        subtitle: d.subtitle ?? (current.subtitle as string),
        description: d.description ?? (current.description as string),
        // null clears the group; undefined keeps the current one
        groupId:
          d.groupId === undefined ? ((current.group_id as number | null) ?? null) : d.groupId,
      });
      if (d.characterIds) await repo.replacePersonaCharacters(id, d.characterIds);
    });
    return c.json(await detailResponse(id));
  });

  app.delete('/:id', async (c) => {
    const id = Number(c.req.param('id'));
    const deleted = await repo.transaction(() => repo.deletePersona(id));
    if (!deleted) return c.json({ error: 'not found' }, 404);
    await storage.removePersonaAvatar(id);
    return c.json({ ok: true });
  });

  // Single link/unlink (used by the character page's modal); the connection
  // stays owned by the persona side.
  app.post('/:id/characters/:characterId', async (c) => {
    const id = Number(c.req.param('id'));
    const characterId = Number(c.req.param('characterId'));
    if (
      !(await db.db.select({ id: p.id }).from(p).where(eq(p.id, id)))[0]
    ) {
      return c.json({ error: 'persona not found' }, 404);
    }
    if (
      !(await db.db
        .select({ id: db.schema.characters.id })
        .from(db.schema.characters)
        .where(eq(db.schema.characters.id, characterId)))[0]
    ) {
      return c.json({ error: 'character not found' }, 404);
    }
    await repo.transaction(() => repo.addPersonaCharacter(id, characterId));
    return c.json({ ok: true });
  });

  app.delete('/:id/characters/:characterId', async (c) => {
    const id = Number(c.req.param('id'));
    const characterId = Number(c.req.param('characterId'));
    if (
      !(await db.db.select({ id: p.id }).from(p).where(eq(p.id, id)))[0]
    ) {
      return c.json({ error: 'persona not found' }, 404);
    }
    const removed = await repo.transaction(() => repo.removePersonaCharacter(id, characterId));
    if (!removed) return c.json({ error: 'not linked' }, 404);
    return c.json({ ok: true });
  });

  app.get('/:id/avatar', async (c) => {
    const id = Number(c.req.param('id'));
    const rows = await db.db.select({ has_avatar: p.hasAvatar }).from(p).where(eq(p.id, id));
    if (!rows[0]?.has_avatar) return c.json({ error: 'no avatar' }, 404);
    const path = storage.personaAvatarPath(id);
    if (!existsSync(path)) return c.json({ error: 'no avatar' }, 404);
    return c.body(new Uint8Array(await readFile(path)), 200, {
      'Content-Type': 'image/png',
      'Cache-Control': 'private, max-age=86400',
    });
  });

  app.put('/:id/avatar', async (c) => {
    const id = Number(c.req.param('id'));
    if (
      !(await db.db.select({ id: p.id }).from(p).where(eq(p.id, id)))[0]
    ) {
      return c.json({ error: 'not found' }, 404);
    }
    const bytes = Buffer.from(await c.req.arrayBuffer());
    if (bytes.length > MAX_AVATAR_BYTES) {
      return c.json({ error: 'avatar too large (max 10 MB)' }, 413);
    }
    if (bytes.length < 8 || !bytes.subarray(0, 8).equals(PNG_SIGNATURE)) {
      return c.json({ error: 'not a PNG file' }, 400);
    }
    await storage.storePersonaAvatar(id, bytes);
    await repo.transaction(() => repo.setPersonaAvatar(id, true));
    return c.json({ ok: true });
  });

  app.delete('/:id/avatar', async (c) => {
    const id = Number(c.req.param('id'));
    if (
      !(await db.db.select({ id: p.id }).from(p).where(eq(p.id, id)))[0]
    ) {
      return c.json({ error: 'not found' }, 404);
    }
    await storage.removePersonaAvatar(id);
    await repo.transaction(() => repo.setPersonaAvatar(id, false));
    return c.json({ ok: true });
  });

  return app;
}

export function personaGroupsRoutes(ctx: AppContext): Hono {
  const { db, repo } = ctx;
  const app = new Hono();

  app.get('/', async (c) => {
    const rows = await db.db
      .select({
        id: db.schema.personaGroups.id,
        name: db.schema.personaGroups.name,
        color: db.schema.personaGroups.color,
        persona_count: sql<number>`(select count(*)::int from personas p where p.group_id = ${db.schema.personaGroups.id})`,
      })
      .from(db.schema.personaGroups)
      .orderBy(sql`lower(${db.schema.personaGroups.name})`);
    return c.json(rows.map(toPersonaGroupWithCount));
  });

  app.post('/', async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'invalid JSON body' }, 400);
    }
    const parsed = groupCreateSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'invalid group', issues: parsed.error.issues }, 400);
    }
    const id = await repo.transaction(() => repo.insertPersonaGroup(parsed.data));
    return c.json({ id, ...parsed.data, personaCount: 0 }, 201);
  });

  app.put('/:id', async (c) => {
    const id = Number(c.req.param('id'));
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'invalid JSON body' }, 400);
    }
    const parsed = groupUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'invalid group', issues: parsed.error.issues }, 400);
    }
    const updated = await repo.transaction(() => repo.updatePersonaGroup(id, parsed.data));
    if (!updated) return c.json({ error: 'not found' }, 404);
    const row = await db.db
      .select()
      .from(db.schema.personaGroups)
      .where(eq(db.schema.personaGroups.id, id));
    return c.json(row[0]);
  });

  app.delete('/:id', async (c) => {
    const id = Number(c.req.param('id'));
    // Personas in this group survive (group_id → NULL via FK).
    const deleted = await repo.transaction(() => repo.deletePersonaGroup(id));
    if (!deleted) return c.json({ error: 'not found' }, 404);
    return c.json({ ok: true });
  });

  return app;
}