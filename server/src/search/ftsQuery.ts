/**
 * Safe tsquery builders for PostgreSQL full-text search — the replacement for
 * the old FTS5 MATCH builder. Every term is emitted as a quoted lexeme
 * (neutralizing operators like &&, ||, !, and embedded quotes); bare words
 * get a `:*` prefix-match suffix, quoted phrases stay exact. Terms are ANDed.
 *
 * The search configuration is `unaccent_simple` (created in
 * db/bootstrap-sql.ts): `simple` dictionary + unaccent, mirroring the old
 * FTS5 unicode61 remove_diacritics tokenizer (no stemming).
 */

/** Column name → tsvector weight, matching the old bm25 weights' ordering intent. */
export const CHARACTER_FTS_COLUMNS = [
  'name',
  'creator',
  'tags',
  'description',
  'personality',
  'scenario',
  'first_mes',
  'mes_example',
  'alternate_greetings',
  'creator_notes',
  'system_prompt',
  'post_history_instructions',
] as const;

export const LOREBOOK_FTS_COLUMNS = [
  'name',
  'description',
  'entry_keys',
  'entry_content',
  'entry_comments',
] as const;

/** ts_rank_cd weights: positional (A..D) fractions in [0,1], scaled from the
 *  old bm25 weights (10,6,8,4,3,3,2,1,1,2,1,1 ÷ 10), truncated to column order. */
export const CHARACTER_RANK_WEIGHTS = [1, 0.6, 0.8, 0.4, 0.3, 0.3, 0.2, 0.1, 0.1, 0.2, 0.1, 0.1] as const;
/** (10,4,8,2,2 ÷ 10) */
export const LOREBOOK_RANK_WEIGHTS = [1, 0.4, 0.8, 0.2, 0.2] as const;

/** The tsquery/tsvector text search configuration used everywhere. */
export const FTS_CONFIG = 'unaccent_simple';

/** A term is only usable if the tokenizer will get at least one letter/digit. */
const HAS_WORD_CHAR = /[\p{L}\p{N}]/u;

/** Quotes a lexeme so it can never inject tsquery syntax. */
function quoteLexeme(term: string): string {
  return `'${term.replaceAll("'", "''")}'`;
}

export interface ParsedFtsQuery {
  /** Lexemes in the order they appeared, e.g. `'mira':* & 'cartograph'`. */
  tsquery: string;
  /** `ts_headline` options for `Snippet` marker compatibility. */
  headlineOptions: string;
}

/**
 * Builds a `to_tsquery` argument from raw user input, or null when there is
 * no searchable content (callers fall back to browse mode).
 */
export function buildTsQuery(input: string): string | null {
  const terms: string[] = [];
  const tokenRe = /"([^"]*)"|(\S+)/g;
  for (const m of input.matchAll(tokenRe)) {
    const phrase = m[1];
    const word = m[2];
    if (phrase !== undefined) {
      const clean = phrase.trim();
      if (HAS_WORD_CHAR.test(clean)) terms.push(quoteLexeme(clean));
    } else if (word !== undefined) {
      const clean = word.replaceAll('*', '');
      if (HAS_WORD_CHAR.test(clean)) terms.push(`${quoteLexeme(clean)}:*`);
    }
  }
  if (terms.length === 0) return null;
  return terms.join(' & ');
}

/**
 * Parses + validates `fields=…` scoping against allowed column names.
 * Returns null when the search should run against all columns.
 */
export function scopeFields(
  fields: readonly string[] | undefined,
  allowedColumns: readonly string[],
): readonly string[] | null {
  if (!fields) return null;
  const valid = fields.filter((f) => (allowedColumns as readonly string[]).includes(f));
  if (valid.length === 0 || valid.length === allowedColumns.length) return null;
  return valid;
}

export function characterMatchQuery(input: string): string | null {
  return buildTsQuery(input);
}

export function lorebookMatchQuery(input: string): string | null {
  return buildTsQuery(input);
}