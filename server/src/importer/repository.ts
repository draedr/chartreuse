import { and, eq, sql } from 'drizzle-orm';
import { hashPayload, sha256, stableStringify } from './hash.js';
import type { NormalizedCharacter, NormalizedLorebook } from './normalize.js';
import * as schema from '../db/schema.js';
import type { Db } from '../db/connection.js';

export interface CharacterMeta {
  sourceHash: string;
  /** sha256 of the original file bytes; keys into DATA_DIR/originals. */
  originalHash: string;
  originalExt: 'png' | 'json';
  originalFilename: string;
  hasAvatar: boolean;
}

export interface LorebookMeta {
  sourceHash: string;
  origin: 'embedded' | 'standalone';
  characterId: number | null;
  /** null for embedded books (no standalone original file). */
  originalHash: string | null;
  originalFilename: string | null;
}

export interface ImportFileRow {
  id: number;
  path: string;
  kind: 'card' | 'lorebook';
  file_hash: string;
  source_hash: string | null;
  entity_type: 'character' | 'lorebook' | null;
  entity_id: number | null;
  status: 'imported' | 'duplicate' | 'updated' | 'quarantined' | 'deleted';
  error: string | null;
  first_seen_at: Date;
  last_processed_at: Date;
}

/** Hash for an embedded book, salted with the parent card's hash so two
 *  characters embedding identical books get separate (cascaded) rows. */
export function embeddedBookHash(parentSourceHash: string, bookRaw: unknown): string {
  return sha256(`${parentSourceHash}:${stableStringify(bookRaw)}`);
}

export { hashPayload };

/** The tsvector expressions per column, in ts_rank_cd weight order.
 *  unaccent() is a text→text dictionary wrapper, so the whole weighted
 *  vector is built with to_tsvector('unaccent_simple', …) — which already strips
 *  diacritics only via the config, so we instead unaccent each text input
 *  before tokenizing. */
const CHARACTER_TSV_WEIGHTS = `
      setweight(to_tsvector('unaccent_simple', coalesce(unaccent(c.name), '')), 'A')
    || setweight(to_tsvector('unaccent_simple', coalesce(unaccent(c.creator), '')), 'B')
    || setweight(to_tsvector('unaccent_simple', coalesce(unaccent((select string_agg(t.name, ' ')
            from character_tags ct join tags t on t.id = ct.tag_id
            where ct.character_id = c.id)), '')), 'A')
    || setweight(to_tsvector('unaccent_simple', coalesce(unaccent(c.description), '')), 'B')
    || setweight(to_tsvector('unaccent_simple', coalesce(unaccent(c.personality), '')), 'C')
    || setweight(to_tsvector('unaccent_simple', coalesce(unaccent(c.scenario), '')), 'C')
    || setweight(to_tsvector('unaccent_simple', coalesce(unaccent(c.first_mes), '')), 'C')
    || setweight(to_tsvector('unaccent_simple', coalesce(unaccent(c.mes_example), '')), 'D')
    || setweight(to_tsvector('unaccent_simple', coalesce(unaccent((select string_agg(g.content, E'\\n')
            from alternate_greetings g where g.character_id = c.id)), '')), 'D')
    || setweight(to_tsvector('unaccent_simple', coalesce(unaccent(c.creator_notes), '')), 'C')
    || setweight(to_tsvector('unaccent_simple', coalesce(unaccent(c.system_prompt), '')), 'D')
    || setweight(to_tsvector('unaccent_simple', coalesce(unaccent(c.post_history_instructions), '')), 'D')`;

const LOREBOOK_TSV = `
      setweight(to_tsvector('unaccent_simple', coalesce(unaccent(lb.name), '')), 'A')
    || setweight(to_tsvector('unaccent_simple', coalesce(unaccent(lb.description), '')), 'C')
    || setweight(to_tsvector('unaccent_simple', coalesce(unaccent((select string_agg(ek.key, ' ')
            from entry_keys ek join lorebook_entries le on le.id = ek.entry_id
            where le.lorebook_id = lb.id)), '')), 'A')
    || setweight(to_tsvector('unaccent_simple', coalesce(unaccent((select string_agg(le.content, E'\\n')
            from lorebook_entries le where le.lorebook_id = lb.id)), '')), 'D')
    || setweight(to_tsvector('unaccent_simple', coalesce(unaccent((select string_agg(le.comment, E'\\n')
            from lorebook_entries le where le.lorebook_id = lb.id)), '')), 'D')`;

/**
 * All database writes live here. Every entity write rewrites the entity's
 * `search_tsv` column inside the same transaction (single code path, no
 * trigger drift). Deletes rely on ON DELETE CASCADE — the tsvector column
 * dies with its row.
 */
export class Repository {
  constructor(private readonly dbx: Db) {}

  transaction<T>(
    fn: (tx: Parameters<Parameters<Db['db']['transaction']>[0]>[0]) => Promise<T>,
  ): Promise<T> {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return this.dbx.db.transaction(fn as any);
  }

  // ---------- lookups ----------

  async findCharacterIdByHash(sourceHash: string): Promise<number | undefined> {
    const row = await this.dbx.db
      .select({ id: schema.characters.id })
      .from(schema.characters)
      .where(eq(schema.characters.sourceHash, sourceHash))
      .limit(1);
    return row[0]?.id;
  }

  /** Matches on the original file bytes (image + embedded card together).
   *  Used by the frontend upload dedup: byte-identical files are skipped. */
  async findCharacterIdByOriginalHash(originalHash: string): Promise<number | undefined> {
    const row = await this.dbx.db
      .select({ id: schema.characters.id })
      .from(schema.characters)
      .where(eq(schema.characters.originalHash, originalHash))
      .limit(1);
    return row[0]?.id;
  }

  async findLorebookIdByHash(sourceHash: string): Promise<number | undefined> {
    const row = await this.dbx.db
      .select({ id: schema.lorebooks.id })
      .from(schema.lorebooks)
      .where(eq(schema.lorebooks.sourceHash, sourceHash))
      .limit(1);
    return row[0]?.id;
  }

  async getImportFile(path: string): Promise<ImportFileRow | undefined> {
    const rows = await this.dbx.db
      .select()
      .from(schema.importFiles)
      .where(eq(schema.importFiles.path, path));
    const r = rows[0];
    if (!r) return undefined;
    // Drizzle returns camelCase keys; map to the snake_case row shape.
    return {
      id: r.id,
      path: r.path,
      kind: r.kind as ImportFileRow['kind'],
      file_hash: r.fileHash,
      source_hash: r.sourceHash,
      entity_type: r.entityType as ImportFileRow['entity_type'],
      entity_id: r.entityId,
      status: r.status as ImportFileRow['status'],
      error: r.error,
      first_seen_at: r.firstSeenAt,
      last_processed_at: r.lastProcessedAt,
    };
  }

  async listActiveImportFiles(): Promise<{ path: string; kind: string }[]> {
    return this.dbx.db
      .select({ path: schema.importFiles.path, kind: schema.importFiles.kind })
      .from(schema.importFiles)
      .where(sql`${schema.importFiles.status} <> 'deleted'`);
  }

  // ---------- characters ----------

  async insertCharacter(c: NormalizedCharacter, meta: CharacterMeta): Promise<number> {
    return this.transaction(async (tx) => {
      const inserted = await tx
        .insert(schema.characters)
        .values(this.characterValues(c, meta))
        .returning({ id: schema.characters.id });
      const id = inserted[0]!.id;
      await this.writeCharacterChildren(tx, id, c, meta.sourceHash);
      await this.reindexCharacterFts(tx, id);
      return id;
    });
  }

  async updateCharacter(id: number, c: NormalizedCharacter, meta: CharacterMeta): Promise<void> {
    await this.transaction(async (tx) => {
      await tx
        .update(schema.characters)
        .set({ ...this.characterValues(c, meta), updatedAt: new Date() })
        .where(eq(schema.characters.id, id));
      // Replace children wholesale (greetings, tags, embedded book).
      await tx.delete(schema.alternateGreetings).where(eq(schema.alternateGreetings.characterId, id));
      await tx.delete(schema.characterTags).where(eq(schema.characterTags.characterId, id));
      await tx
        .delete(schema.lorebooks)
        .where(and(eq(schema.lorebooks.characterId, id), eq(schema.lorebooks.origin, 'embedded')));
      await this.writeCharacterChildren(tx, id, c, meta.sourceHash);
      await this.reindexCharacterFts(tx, id);
    });
  }

  async deleteCharacter(id: number): Promise<boolean> {
    const res = await this.dbx.db
      .delete(schema.characters)
      .where(eq(schema.characters.id, id))
      .returning({ id: schema.characters.id });
    return res.length > 0;
  }

  private characterValues(c: NormalizedCharacter, meta: CharacterMeta) {
    // Mirrors the prompt-relevant text only (creator_notes excluded).
    const textLength = [
      c.description,
      c.personality,
      c.scenario,
      c.firstMes,
      c.mesExample,
      c.systemPrompt,
      c.postHistoryInstructions,
      ...c.alternateGreetings,
    ].reduce((n, s) => n + s.length, 0);
    return {
      name: c.name,
      description: c.description,
      personality: c.personality,
      scenario: c.scenario,
      firstMes: c.firstMes,
      mesExample: c.mesExample,
      creatorNotes: c.creatorNotes,
      systemPrompt: c.systemPrompt,
      postHistoryInstructions: c.postHistoryInstructions,
      creator: c.creator,
      characterVersion: c.characterVersion,
      spec: c.spec,
      specVersion: c.specVersion,
      extensionsJson: JSON.stringify(c.extensions),
      rawJson: JSON.stringify(c.raw),
      sourceHash: meta.sourceHash,
      originalHash: meta.originalHash,
      originalExt: meta.originalExt,
      originalFilename: meta.originalFilename,
      hasAvatar: meta.hasAvatar,
      textLength,
    };
  }

  private async writeCharacterChildren(
    tx: Parameters<Parameters<Db["db"]["transaction"]>[0]>[0],
    id: number,
    c: NormalizedCharacter,
    sourceHash: string,
  ): Promise<void> {
    if (c.alternateGreetings.length > 0) {
      await tx.insert(schema.alternateGreetings).values(
        c.alternateGreetings.map((content, position) => ({ characterId: id, position, content })),
      );
    }

    for (const tag of c.tags) {
      // Insert-or-ignore on the case-insensitive tag unique index (raw SQL:
      // drizzle can't target a functional unique index via onConflictDoNothing).
      await tx.execute(
        sql`insert into tags (name) values (${tag})
            on conflict (lower(name)) do nothing`,
      );
      const tagRow = await tx.execute<{ id: number }>(
        sql`select id from tags where lower(name) = lower(${tag}) limit 1`,
      );
      const tagId = tagRow.rows[0]?.id;
      if (tagId !== undefined) {
        await tx
          .insert(schema.characterTags)
          .values({ characterId: id, tagId })
          .onConflictDoNothing();
      }
    }

    if (c.book) {
      await this.insertLorebookWith(tx, c.book, {
        sourceHash: embeddedBookHash(sourceHash, c.book.raw),
        origin: 'embedded',
        characterId: id,
        originalHash: null,
        originalFilename: null,
      });
    }
  }

  // ---------- lorebooks ----------

  async insertLorebook(lb: NormalizedLorebook, meta: LorebookMeta): Promise<number> {
    return this.transaction(async (tx) => this.insertLorebookWith(tx, lb, meta));
  }

  private async insertLorebookWith(
    tx: Parameters<Parameters<Db["db"]["transaction"]>[0]>[0],
    lb: NormalizedLorebook,
    meta: LorebookMeta,
  ): Promise<number> {
    const inserted = await tx
      .insert(schema.lorebooks)
      .values(this.lorebookValues(lb, meta))
      .returning({ id: schema.lorebooks.id });
    const id = inserted[0]!.id;
    await this.writeLorebookEntries(tx, id, lb);
    await this.reindexLorebookFts(tx, id);
    return id;
  }

  async updateLorebook(id: number, lb: NormalizedLorebook, meta: LorebookMeta): Promise<void> {
    await this.transaction(async (tx) => {
      await tx
        .update(schema.lorebooks)
        .set({ ...this.lorebookValues(lb, meta), updatedAt: new Date() })
        .where(eq(schema.lorebooks.id, id));
      await tx.delete(schema.lorebookEntries).where(eq(schema.lorebookEntries.lorebookId, id));
      await this.writeLorebookEntries(tx, id, lb);
      await this.reindexLorebookFts(tx, id);
    });
  }

  async deleteLorebook(id: number): Promise<boolean> {
    const res = await this.dbx.db
      .delete(schema.lorebooks)
      .where(eq(schema.lorebooks.id, id))
      .returning({ id: schema.lorebooks.id });
    return res.length > 0;
  }

  private lorebookValues(lb: NormalizedLorebook, meta: LorebookMeta) {
    return {
      name: lb.name,
      description: lb.description,
      origin: meta.origin,
      characterId: meta.characterId,
      scanDepth: lb.scanDepth,
      tokenBudget: lb.tokenBudget,
      recursiveScanning: lb.recursiveScanning,
      extensionsJson: JSON.stringify(lb.extensions),
      rawJson: JSON.stringify(lb.raw),
      sourceHash: meta.sourceHash,
      originalHash: meta.originalHash,
      originalFilename: meta.originalFilename,
    };
  }

  private async writeLorebookEntries(
    tx: Parameters<Parameters<Db["db"]["transaction"]>[0]>[0],
    id: number,
    lb: NormalizedLorebook,
  ): Promise<void> {
    for (const [i, e] of lb.entries.entries()) {
      const inserted = await tx
        .insert(schema.lorebookEntries)
        .values({
          lorebookId: id,
          positionIdx: i,
          sourceUid: e.sourceUid,
          content: e.content,
          comment: e.comment,
          enabled: e.enabled,
          constant: e.constant,
          selective: e.selective,
          insertionOrder: e.insertionOrder,
          insertPosition: e.insertPosition,
          caseSensitive: e.caseSensitive,
          priority: e.priority,
          probability: e.probability,
          keysJson: JSON.stringify(e.keys),
          secondaryKeysJson: JSON.stringify(e.secondaryKeys),
          extensionsJson: JSON.stringify(e.extensions),
        })
        .returning({ id: schema.lorebookEntries.id });
      const entryId = inserted[0]!.id;
      for (const k of e.keys) {
        await tx
          .insert(schema.entryKeys)
          .values({ entryId, key: k, secondary: false })
          .onConflictDoNothing();
      }
      for (const k of e.secondaryKeys) {
        await tx
          .insert(schema.entryKeys)
          .values({ entryId, key: k, secondary: true })
          .onConflictDoNothing();
      }
    }
  }

  // ---------- FTS ----------

  private async reindexCharacterFts(tx: Parameters<Parameters<Db["db"]["transaction"]>[0]>[0], id: number): Promise<void> {
    await tx.execute(
      sql.raw(
        `update characters c set search_tsv = (` +
          CHARACTER_TSV_WEIGHTS +
          `) where c.id = ${id}`,
      ),
    );
  }

  private async reindexLorebookFts(tx: Parameters<Parameters<Db["db"]["transaction"]>[0]>[0], id: number): Promise<void> {
    await tx.execute(
      sql.raw(
        `update lorebooks lb set search_tsv = (` +
          LOREBOOK_TSV +
          `) where lb.id = ${id}`,
      ),
    );
  }

  async rebuildFts(): Promise<void> {
    await this.transaction(async (tx) => {
      await tx.execute(
        sql.raw(`update characters c set search_tsv = (` + CHARACTER_TSV_WEIGHTS + `)`),
      );
      await tx.execute(
        sql.raw(`update lorebooks lb set search_tsv = (` + LOREBOOK_TSV + `)`),
      );
    });
  }

  // ---------- personas ----------
  // User-authored content; instant writes (no import queue, no FTS).

  async insertPersona(p: {
    name: string;
    subtitle: string;
    description: string;
    groupId: number | null;
  }): Promise<number> {
    const res = await this.dbx.db
      .insert(schema.personas)
      .values({ name: p.name, subtitle: p.subtitle, description: p.description, groupId: p.groupId })
      .returning({ id: schema.personas.id });
    return res[0]!.id;
  }

  async updatePersona(
    id: number,
    p: { name: string; subtitle: string; description: string; groupId: number | null },
  ): Promise<boolean> {
    const res = await this.dbx.db
      .update(schema.personas)
      .set({ ...p, updatedAt: new Date() })
      .where(eq(schema.personas.id, id))
      .returning({ id: schema.personas.id });
    return res.length > 0;
  }

  async deletePersona(id: number): Promise<boolean> {
    const res = await this.dbx.db
      .delete(schema.personas)
      .where(eq(schema.personas.id, id))
      .returning({ id: schema.personas.id });
    return res.length > 0;
  }

  async setPersonaAvatar(id: number, has: boolean): Promise<void> {
    await this.dbx.db
      .update(schema.personas)
      .set({ hasAvatar: has, updatedAt: new Date() })
      .where(eq(schema.personas.id, id));
  }

  private async touchPersona(tx: Parameters<Parameters<Db["db"]["transaction"]>[0]>[0], personaId: number): Promise<void> {
    await tx
      .update(schema.personas)
      .set({ updatedAt: new Date() })
      .where(eq(schema.personas.id, personaId));
  }

  async addPersonaCharacter(personaId: number, characterId: number): Promise<void> {
    await this.transaction(async (tx) => {
      await tx
        .insert(schema.personaCharacters)
        .values({ personaId, characterId })
        .onConflictDoNothing();
      await this.touchPersona(tx, personaId);
    });
  }

  async removePersonaCharacter(personaId: number, characterId: number): Promise<boolean> {
    return this.transaction(async (tx) => {
      const res = await tx
        .delete(schema.personaCharacters)
        .where(
          and(
            eq(schema.personaCharacters.personaId, personaId),
            eq(schema.personaCharacters.characterId, characterId),
          ),
        )
        .returning({ personaId: schema.personaCharacters.personaId });
      if (res.length > 0) await this.touchPersona(tx, personaId);
      return res.length > 0;
    });
  }

  async replacePersonaCharacters(personaId: number, characterIds: number[]): Promise<void> {
    await this.transaction(async (tx) => {
      await tx
        .delete(schema.personaCharacters)
        .where(eq(schema.personaCharacters.personaId, personaId));
      for (const cid of characterIds) {
        await tx
          .insert(schema.personaCharacters)
          .values({ personaId, characterId: cid })
          .onConflictDoNothing();
      }
      await this.touchPersona(tx, personaId);
    });
  }

  async insertPersonaGroup(g: { name: string; color: string }): Promise<number> {
    const res = await this.dbx.db
      .insert(schema.personaGroups)
      .values(g)
      .returning({ id: schema.personaGroups.id });
    return res[0]!.id;
  }

  async updatePersonaGroup(id: number, g: { name?: string; color?: string }): Promise<boolean> {
    const res = await this.dbx.db
      .update(schema.personaGroups)
      .set(g)
      .where(eq(schema.personaGroups.id, id))
      .returning({ id: schema.personaGroups.id });
    return res.length > 0;
  }

  async deletePersonaGroup(id: number): Promise<boolean> {
    // Personas in the group survive; FK sets their group_id to NULL.
    const res = await this.dbx.db
      .delete(schema.personaGroups)
      .where(eq(schema.personaGroups.id, id))
      .returning({ id: schema.personaGroups.id });
    return res.length > 0;
  }

  // ---------- chats ----------
  // Uploaded SillyTavern .jsonl backups; the file lives on disk, this row is
  // its metadata. Cascades when the parent character is deleted.

  async insertChat(c: {
    characterId: number;
    originalFilename: string;
    userName: string;
    characterName: string;
    createDate: string;
    messageCount: number;
    fileSize: number;
  }): Promise<number> {
    const res = await this.dbx.db.insert(schema.chats).values(c).returning({ id: schema.chats.id });
    return res[0]!.id;
  }

  async renameChat(id: number, originalFilename: string): Promise<boolean> {
    const res = await this.dbx.db
      .update(schema.chats)
      .set({ originalFilename })
      .where(eq(schema.chats.id, id))
      .returning({ id: schema.chats.id });
    return res.length > 0;
  }

  async deleteChat(id: number): Promise<boolean> {
    const res = await this.dbx.db
      .delete(schema.chats)
      .where(eq(schema.chats.id, id))
      .returning({ id: schema.chats.id });
    return res.length > 0;
  }

  // ---------- import bookkeeping ----------

  async upsertImportFile(row: {
    path: string;
    kind: 'card' | 'lorebook';
    fileHash: string;
    sourceHash: string | null;
    entityType: 'character' | 'lorebook' | null;
    entityId: number | null;
    status: ImportFileRow['status'];
    error: string | null;
  }): Promise<void> {
    await this.dbx.db
      .insert(schema.importFiles)
      .values({ ...row, lastProcessedAt: new Date() })
      .onConflictDoUpdate({
        target: schema.importFiles.path,
        set: {
          kind: row.kind,
          fileHash: row.fileHash,
          sourceHash: row.sourceHash,
          entityType: row.entityType,
          entityId: row.entityId,
          status: row.status,
          error: row.error,
          lastProcessedAt: new Date(),
        },
      });
  }

  async markFileDeleted(path: string): Promise<boolean> {
    const res = await this.dbx.db
      .update(schema.importFiles)
      .set({ status: 'deleted', lastProcessedAt: new Date() })
      .where(and(eq(schema.importFiles.path, path), sql`${schema.importFiles.status} <> 'deleted'`))
      .returning({ id: schema.importFiles.id });
    return res.length > 0;
  }

  async appendLog(row: {
    path: string;
    kind: 'card' | 'lorebook';
    action: string;
    detail: string | null;
    entityType: 'character' | 'lorebook' | null;
    entityId: number | null;
  }): Promise<void> {
    await this.dbx.db.insert(schema.importLog).values(row);
  }
}