import type {
  CharacterDetail,
  CharacterPersonaRef,
  CharacterSummary,
  ChatSummary,
  LorebookDetail,
  LorebookEntry,
  LorebookSummary,
  PersonaDetail,
  PersonaGroupWithCount,
  PersonaSummary,
  Spec,
} from '@chartreuse/shared';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;

export function toCharacterSummary(row: Row, tags: string[]): CharacterSummary {
  const summary: CharacterSummary = {
    id: row.id,
    name: row.name,
    creator: row.creator,
    tags,
    spec: row.spec as Spec,
    hasAvatar: !!(row.has_avatar ?? row.hasAvatar),
    hasLorebook: !!row.has_lorebook,
    textLength: row.text_length ?? 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
  if (typeof row.snip === 'string' && row.snip.length > 0) summary.snippet = row.snip;
  return summary;
}

export function toCharacterDetail(
  row: Row,
  tags: string[],
  greetings: string[],
  lorebooks: { id: number; name: string; origin: 'embedded' | 'standalone'; entry_count: number }[],
  personas: Row[],
): CharacterDetail {
  return {
    id: row.id,
    name: row.name,
    creator: row.creator,
    tags,
    spec: row.spec as Spec,
    specVersion: row.spec_version ?? row.specVersion,
    hasAvatar: !!(row.has_avatar ?? row.hasAvatar),
    hasLorebook: lorebooks.length > 0,
    textLength: row.text_length ?? row.textLength ?? 0,
    createdAt: row.created_at ?? row.createdAt,
    updatedAt: row.updated_at ?? row.updatedAt,
    description: row.description,
    personality: row.personality,
    scenario: row.scenario,
    firstMes: row.first_mes ?? row.firstMes,
    mesExample: row.mes_example ?? row.mesExample,
    creatorNotes: row.creator_notes ?? row.creatorNotes,
    systemPrompt: row.system_prompt ?? row.systemPrompt,
    postHistoryInstructions: row.post_history_instructions ?? row.postHistoryInstructions,
    characterVersion: row.character_version ?? row.characterVersion,
    alternateGreetings: greetings,
    lorebooks: lorebooks.map((lb) => ({
      id: lb.id,
      name: lb.name,
      origin: lb.origin,
      entryCount: lb.entry_count,
    })),
    personas: personas.map(toCharacterPersonaRef),
    extensions: safeParse(row.extensions_json ?? row.extensionsJson),
    originalFilename: row.original_filename ?? row.originalFilename,
    originalExt: row.original_ext ?? row.originalExt,
  };
}

export function toLorebookSummary(row: Row): LorebookSummary {
  const characterId = row.character_id ?? row.characterId;
  const summary: LorebookSummary = {
    id: row.id,
    name: row.name,
    origin: row.origin,
    character:
      characterId != null
        ? { id: characterId, name: row.character_name ?? row.characterName ?? '' }
        : null,
    entryCount: row.entry_count ?? row.entryCount ?? 0,
    textLength: row.text_length ?? row.textLength ?? 0,
    createdAt: row.created_at ?? row.createdAt,
    updatedAt: row.updated_at ?? row.updatedAt,
  };
  if (typeof row.snip === 'string' && row.snip.length > 0) summary.snippet = row.snip;
  return summary;
}

export function toLorebookEntry(row: Row): LorebookEntry {
  const caseSensitive = row.case_sensitive ?? row.caseSensitive ?? null;
  return {
    id: row.id,
    positionIdx: row.position_idx ?? row.positionIdx,
    sourceUid: row.source_uid ?? row.sourceUid,
    keys: safeParseArray(row.keys_json ?? row.keysJson),
    secondaryKeys: safeParseArray(row.secondary_keys_json ?? row.secondaryKeysJson),
    content: row.content,
    comment: row.comment,
    enabled: !!row.enabled,
    constant: !!row.constant,
    selective: !!row.selective,
    insertionOrder: row.insertion_order ?? row.insertionOrder,
    insertPosition: row.insert_position ?? row.insertPosition,
    caseSensitive: caseSensitive === null ? null : !!caseSensitive,
    priority: row.priority,
    probability: row.probability,
  };
}

export function toLorebookDetail(row: Row, entries: Row[]): LorebookDetail {
  const characterId = row.character_id ?? row.characterId;
  return {
    id: row.id,
    name: row.name,
    origin: row.origin,
    character:
      characterId != null
        ? { id: characterId, name: row.character_name ?? row.characterName ?? '' }
        : null,
    entryCount: entries.length,
    textLength: entries.reduce((n, e) => n + String(e.content ?? '').length, 0),
    createdAt: row.created_at ?? row.createdAt,
    updatedAt: row.updated_at ?? row.updatedAt,
    description: row.description,
    scanDepth: row.scan_depth ?? row.scanDepth,
    tokenBudget: row.token_budget ?? row.tokenBudget,
    recursiveScanning:
      (row.recursive_scanning ?? row.recursiveScanning ?? null) === null
        ? null
        : !!(row.recursive_scanning ?? row.recursiveScanning),
    entries: entries.map(toLorebookEntry),
    extensions: safeParse(row.extensions_json ?? row.extensionsJson),
  };
}

// ---------- chats ----------

/** Normalizes a Drizzle camelCase chats row (or snake_case row) to wire shape. */
export function toChatSummary(row: Row): ChatSummary {
  const characterId = row.character_id ?? row.characterId;
  const originalFilename = row.original_filename ?? row.originalFilename;
  const userName = row.user_name ?? row.userName ?? '';
  const characterName = row.character_name ?? row.characterName ?? '';
  const createDate = row.create_date ?? row.createDate ?? '';
  const messageCount = row.message_count ?? row.messageCount ?? 0;
  const fileSize = row.file_size ?? row.fileSize ?? 0;
  return {
    id: row.id,
    characterId,
    originalFilename,
    userName,
    characterName,
    createDate,
    messageCount,
    fileSize,
    createdAt: row.created_at ?? row.createdAt,
  };
}

// ---------- personas ----------

function rowGroup(row: Row): { id: number; name: string; color: string } | null {
  const groupId = row.group_id ?? row.groupId;
  const groupName = row.group_name ?? row.groupName;
  return groupId != null && groupName != null
    ? { id: groupId, name: groupName, color: row.group_color ?? row.groupColor }
    : null;
}

export function toPersonaSummary(row: Row): PersonaSummary {
  const description: string = row.description ?? '';
  return {
    id: row.id,
    name: row.name,
    subtitle: row.subtitle ?? '',
    hasAvatar: !!(row.has_avatar ?? row.hasAvatar),
    group: rowGroup(row),
    characterCount: row.character_count ?? 0,
    descriptionSnippet:
      description.length > 200 ? `${description.slice(0, 200)}…` : description,
    createdAt: row.created_at ?? row.createdAt,
    updatedAt: row.updated_at ?? row.updatedAt,
  };
}

export function toPersonaDetail(
  row: Row,
  characters: { id: number; name: string; has_avatar: number }[],
): PersonaDetail {
  return {
    ...toPersonaSummary(row),
    description: row.description,
    characters: characters.map((c) => ({
      id: c.id,
      name: c.name,
      hasAvatar: !!c.has_avatar,
    })),
  };
}

export function toPersonaGroupWithCount(row: Row): PersonaGroupWithCount {
  return { id: row.id, name: row.name, color: row.color, personaCount: row.persona_count ?? 0 };
}

function toCharacterPersonaRef(row: Row): CharacterPersonaRef {
  return {
    id: row.id,
    name: row.name,
    hasAvatar: !!(row.has_avatar ?? row.hasAvatar),
    group:
      row.group_name != null ? { name: row.group_name, color: row.group_color } : null,
  };
}

export function safeParse(json: unknown): Record<string, unknown> {
  if (typeof json !== 'string') return {};
  try {
    const v = JSON.parse(json);
    return v !== null && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}

function safeParseArray(json: unknown): string[] {
  if (typeof json !== 'string') return [];
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}
