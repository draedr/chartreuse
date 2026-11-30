/**
 * Converts a stored lorebook (header row + entry rows) into a standalone
 * SillyTavern world-info JSON document — used to export embedded lorebooks,
 * which have no original file of their own.
 */

const POSITION_TO_NUMBER: Record<string, number> = {
  before_char: 0,
  after_char: 1,
  before_authors_note: 2,
  after_authors_note: 3,
  at_depth: 4,
  before_example_messages: 5,
  after_example_messages: 6,
};

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;

/** Reads a (possibly absent) key from camel/snake row variants. */
const pick = (row: Row, snake: string, camel: string): any =>
  row[snake] !== undefined ? row[snake] : row[camel];

export function buildWorldInfoExport(header: Row, entryRows: Row[]): unknown {
  const entries: Record<string, unknown> = {};
  entryRows.forEach((row, i) => {
    const posLabel: string = pick(row, 'insert_position', 'insertPosition') ?? '';
    const numeric = POSITION_TO_NUMBER[posLabel];
    const probability = pick(row, 'probability', 'probability');
    const caseSensitive = pick(row, 'case_sensitive', 'caseSensitive');
    entries[String(i)] = {
      uid: i,
      key: parseArr(pick(row, 'keys_json', 'keysJson')),
      keysecondary: parseArr(pick(row, 'secondary_keys_json', 'secondaryKeysJson')),
      comment: row.comment ?? '',
      content: row.content ?? '',
      constant: !!row.constant,
      selective: !!row.selective,
      order: pick(row, 'insertion_order', 'insertionOrder') ?? 0,
      position: numeric ?? (Number.isInteger(Number(posLabel)) && posLabel !== '' ? Number(posLabel) : 0),
      disable: !row.enabled,
      probability: probability ?? 100,
      useProbability: probability != null,
      ...(caseSensitive != null ? { caseSensitive: !!caseSensitive } : {}),
    };
  });

  return {
    name: header.name,
    description: header.description ?? '',
    ...(pick(header, 'scan_depth', 'scanDepth') != null
      ? { scan_depth: pick(header, 'scan_depth', 'scanDepth') }
      : {}),
    ...(pick(header, 'token_budget', 'tokenBudget') != null
      ? { token_budget: pick(header, 'token_budget', 'tokenBudget') }
      : {}),
    ...(pick(header, 'recursive_scanning', 'recursiveScanning') != null
      ? { recursive_scanning: !!pick(header, 'recursive_scanning', 'recursiveScanning') }
      : {}),
    entries,
  };
}

function parseArr(json: unknown): string[] {
  if (typeof json !== 'string') return [];
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
