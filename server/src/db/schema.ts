/**
 * Drizzle schema for PostgreSQL — the single source of truth for all tables.
 * See docs/backend/database.md for the full data model.
 *
 * Notes on conventions ported from the SQLite schema:
 *  - Booleans are native `boolean`, timestamps are `timestamptz` (default now()).
 *  - Case-insensitive comparisons use `lower()` functional indexes instead of
 *    SQLite's `COLLATE NOCASE`.
 *  - Full-text search uses `tsvector` columns (`searchTsv`) maintained by the
 *    Repository inside every entity-write transaction, with GIN indexes.
 */
import {
  boolean,
  customType,
  index,
  integer,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

/** Bare `tsvector` column type (drizzle has no built-in tsvector). */
const tsvector = (name: string) =>
  customType<{ data: string; driverData: string }>({
    dataType: () => 'tsvector',
  })(name);

// ============ characters ============

export const characters = pgTable(
  'characters',
  {
    id: serial('id').primaryKey(),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    personality: text('personality').notNull().default(''),
    scenario: text('scenario').notNull().default(''),
    firstMes: text('first_mes').notNull().default(''),
    mesExample: text('mes_example').notNull().default(''),
    creatorNotes: text('creator_notes').notNull().default(''),
    systemPrompt: text('system_prompt').notNull().default(''),
    postHistoryInstructions: text('post_history_instructions').notNull().default(''),
    creator: text('creator').notNull().default(''),
    characterVersion: text('character_version').notNull().default(''),
    spec: text('spec').notNull(),
    specVersion: text('spec_version').notNull().default(''),
    extensionsJson: text('extensions_json').notNull().default('{}'),
    rawJson: text('raw_json').notNull(),
    sourceHash: text('source_hash').notNull(),
    originalHash: text('original_hash').notNull(),
    originalExt: text('original_ext').notNull(),
    originalFilename: text('original_filename').notNull(),
    hasAvatar: boolean('has_avatar').notNull().default(false),
    textLength: integer('text_length').notNull().default(0),
    /** Weighted tsvector over name/creator/tags/text fields; GIN-indexed.
     *  Maintained by the Repository inside every entity-write transaction. */
    searchTsv: tsvector('search_tsv'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('ux_characters_source_hash').on(t.sourceHash),
    index('idx_characters_name_lower').on(sql`lower(${t.name})`),
    index('idx_characters_creator_lower').on(sql`lower(${t.creator})`),
    index('idx_characters_original_hash').on(t.originalHash),
    index('idx_characters_created_at').on(t.createdAt),
    index('idx_characters_updated_at').on(t.updatedAt),
    index('idx_characters_text_length').on(t.textLength),
  ],
);

export const alternateGreetings = pgTable(
  'alternate_greetings',
  {
    characterId: integer('character_id')
      .notNull()
      .references(() => characters.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    content: text('content').notNull(),
  },
  (t) => [primaryKey({ columns: [t.characterId, t.position] })],
);

export const tags = pgTable(
  'tags',
  {
    id: serial('id').primaryKey(),
    name: text('name').notNull(),
  },
  (t) => [uniqueIndex('ux_tags_name_lower').on(sql`lower(${t.name})`)],
);

export const characterTags = pgTable(
  'character_tags',
  {
    characterId: integer('character_id')
      .notNull()
      .references(() => characters.id, { onDelete: 'cascade' }),
    tagId: integer('tag_id')
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' }),
  },
  (t) => [
    primaryKey({ columns: [t.characterId, t.tagId] }),
    index('idx_character_tags_tag').on(t.tagId),
  ],
);

// ============ lorebooks ============

export const lorebooks = pgTable(
  'lorebooks',
  {
    id: serial('id').primaryKey(),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    origin: text('origin').notNull(),
    characterId: integer('character_id').references(() => characters.id, {
      onDelete: 'cascade',
    }),
    scanDepth: integer('scan_depth'),
    tokenBudget: integer('token_budget'),
    recursiveScanning: boolean('recursive_scanning'),
    extensionsJson: text('extensions_json').notNull().default('{}'),
    rawJson: text('raw_json').notNull(),
    sourceHash: text('source_hash').notNull(),
    originalHash: text('original_hash'),
    originalFilename: text('original_filename'),
    /** Weighted tsvector over name/description/entry keys+content+comments. */
    searchTsv: tsvector('search_tsv'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('ux_lorebooks_source_hash').on(t.sourceHash),
    index('idx_lorebooks_character').on(t.characterId),
    index('idx_lorebooks_name_lower').on(sql`lower(${t.name})`),
    index('idx_lorebooks_created_at').on(t.createdAt),
    index('idx_lorebooks_updated_at').on(t.updatedAt),
  ],
);

export const lorebookEntries = pgTable(
  'lorebook_entries',
  {
    id: serial('id').primaryKey(),
    lorebookId: integer('lorebook_id')
      .notNull()
      .references(() => lorebooks.id, { onDelete: 'cascade' }),
    positionIdx: integer('position_idx').notNull(),
    sourceUid: text('source_uid'),
    content: text('content').notNull().default(''),
    comment: text('comment').notNull().default(''),
    enabled: boolean('enabled').notNull().default(true),
    constant: boolean('constant').notNull().default(false),
    selective: boolean('selective').notNull().default(false),
    insertionOrder: integer('insertion_order').notNull().default(0),
    insertPosition: text('insert_position').notNull().default(''),
    caseSensitive: boolean('case_sensitive'),
    priority: integer('priority'),
    probability: integer('probability'),
    keysJson: text('keys_json').notNull().default('[]'),
    secondaryKeysJson: text('secondary_keys_json').notNull().default('[]'),
    extensionsJson: text('extensions_json').notNull().default('{}'),
  },
  (t) => [index('idx_entries_lorebook').on(t.lorebookId)],
);

export const entryKeys = pgTable(
  'entry_keys',
  {
    entryId: integer('entry_id')
      .notNull()
      .references(() => lorebookEntries.id, { onDelete: 'cascade' }),
    key: text('key').notNull(),
    secondary: boolean('secondary').notNull().default(false),
  },
  (t) => [
    primaryKey({ columns: [t.entryId, t.key, t.secondary] }),
    index('idx_entry_keys_key_lower').on(sql`lower(${t.key})`),
  ],
);

// ============ personas ============

export const personaGroups = pgTable('persona_groups', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  color: text('color').notNull(),
});

export const personas = pgTable(
  'personas',
  {
    id: serial('id').primaryKey(),
    name: text('name').notNull(),
    subtitle: text('subtitle').notNull().default(''),
    description: text('description').notNull().default(''),
    groupId: integer('group_id').references(() => personaGroups.id, {
      onDelete: 'set null',
    }),
    hasAvatar: boolean('has_avatar').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_personas_name_lower').on(sql`lower(${t.name})`),
    index('idx_personas_group').on(t.groupId),
    index('idx_personas_created_at').on(t.createdAt),
    index('idx_personas_updated_at').on(t.updatedAt),
  ],
);

export const personaCharacters = pgTable(
  'persona_characters',
  {
    personaId: integer('persona_id')
      .notNull()
      .references(() => personas.id, { onDelete: 'cascade' }),
    characterId: integer('character_id')
      .notNull()
      .references(() => characters.id, { onDelete: 'cascade' }),
  },
  (t) => [
    primaryKey({ columns: [t.personaId, t.characterId] }),
    index('idx_persona_characters_character').on(t.characterId),
  ],
);

// ============ chats ============

export const chats = pgTable(
  'chats',
  {
    id: serial('id').primaryKey(),
    characterId: integer('character_id')
      .notNull()
      .references(() => characters.id, { onDelete: 'cascade' }),
    originalFilename: text('original_filename').notNull(),
    userName: text('user_name').notNull().default(''),
    characterName: text('character_name').notNull().default(''),
    createDate: text('create_date').notNull().default(''),
    messageCount: integer('message_count').notNull().default(0),
    fileSize: integer('file_size').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_chats_character').on(t.characterId),
    index('idx_chats_created_at').on(t.createdAt),
  ],
);

// ============ import bookkeeping ============

export const importFiles = pgTable(
  'import_files',
  {
    id: serial('id').primaryKey(),
    path: text('path').notNull(),
    kind: text('kind').notNull(),
    fileHash: text('file_hash').notNull(),
    sourceHash: text('source_hash'),
    entityType: text('entity_type'),
    entityId: integer('entity_id'),
    status: text('status').notNull(),
    error: text('error'),
    firstSeenAt: timestamp('first_seen_at', { withTimezone: true }).notNull().defaultNow(),
    lastProcessedAt: timestamp('last_processed_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex('ux_import_files_path').on(t.path),
    index('idx_import_files_status').on(t.status),
  ],
);

export const importLog = pgTable(
  'import_log',
  {
    id: serial('id').primaryKey(),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
    path: text('path').notNull(),
    kind: text('kind').notNull(),
    action: text('action').notNull(),
    detail: text('detail'),
    entityType: text('entity_type'),
    entityId: integer('entity_id'),
  },
  (t) => [index('idx_import_log_at').on(t.at), index('idx_import_log_id_desc').on(t.id)],
);

export const settings = pgTable('settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});