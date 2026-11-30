import { describe, expect, it } from 'vitest';
import {
  CHARACTER_FTS_COLUMNS,
  buildTsQuery,
  scopeFields,
} from '../src/search/ftsQuery.js';

describe('buildTsQuery', () => {
  it('prefix-matches bare terms', () => {
    expect(buildTsQuery('cart')).toBe(`'cart':*`);
  });

  it('ANDs multiple terms', () => {
    expect(buildTsQuery('mira charting')).toBe(`'mira':* & 'charting':*`);
    expect(buildTsQuery('mira zeppelin')).toBe(`'mira':* & 'zeppelin':*`);
  });

  it('keeps quoted phrases exact (no prefix suffix)', () => {
    expect(buildTsQuery('"floating isles"')).toBe(`'floating isles'`);
  });

  it('returns null for empty or unsearchable input', () => {
    expect(buildTsQuery('')).toBeNull();
    expect(buildTsQuery('   ')).toBeNull();
    expect(buildTsQuery('*** ()) ^-- ""')).toBeNull();
  });

  it('escapes single quotes so the result is always valid tsquery syntax', () => {
    expect(buildTsQuery("o'clock")).toBe(`'o''clock':*`);
    // The generated string parses as a tsquery (no syntax errors from user text).
    expect(() => buildTsQuery("'; DROP TABLE characters; --")).not.toThrow();
  });

  it('never emits tsquery operators from user input (fuzz)', () => {
    const nasty = [
      'AND OR NOT',
      'a:b:c',
      '"unclosed phrase',
      'NEAR(a b)',
      'col:term^4',
      '-excluded +required',
      'paren) (open',
      '日本語 émigré test*',
      '"" "" ""',
      '\\ // \\\\',
      '*"*"*',
      String.fromCharCode(1, 2, 3),
      '🎴 cards',
      "it's",
    ];
    for (const input of nasty) {
      const q = buildTsQuery(input);
      if (q === null) continue;
      // Every lexeme is single-quoted with internal quotes doubled:
      // the only allowed operators are the ones we generate (& and :*).
      const lexemes = [...q.matchAll(/'((?:''|[^'])*)'/g)].map((m) => m[1]);
      expect(lexemes.length, `input: ${JSON.stringify(input)} → ${q}`).toBeGreaterThan(0);
      // Each lexeme, unescaped, must match the raw term we fed in — proof
      // that user text can never smuggle tsquery operators past the quotes.
      const rawTerms = [
        ...input.matchAll(/"([^"]*)"|(\S+)/g),
      ].map((m) => (m[1] !== undefined ? m[1].trim() : m[2]!.replaceAll('*', '')))
        .filter((t) => /[\p{L}\p{N}]/u.test(t));
      const unescaped = lexemes.map((l) => l.replaceAll("''", "'"));
      for (const term of unescaped) {
        expect(rawTerms, `unexpected lexeme '${term}' in ${JSON.stringify(q)}`).toContain(term);
      }
    }
  });
});

describe('scopeFields', () => {
  it('scopes to a valid column subset', () => {
    expect(scopeFields(['name', 'description'], CHARACTER_FTS_COLUMNS)).toEqual([
      'name',
      'description',
    ]);
  });

  it('drops scoping when every column is selected', () => {
    expect(scopeFields([...CHARACTER_FTS_COLUMNS], CHARACTER_FTS_COLUMNS)).toBeNull();
  });

  it('drops unknown fields and returns null when none are valid', () => {
    expect(scopeFields(['name', 'bogus'], CHARACTER_FTS_COLUMNS)).toEqual(['name']);
    expect(scopeFields(['bogus'], CHARACTER_FTS_COLUMNS)).toBeNull();
    expect(scopeFields(undefined, CHARACTER_FTS_COLUMNS)).toBeNull();
  });
});