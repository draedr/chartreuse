-- Full-text search: tsvector columns maintained by the Repository inside
-- every entity-write transaction (NOT generated columns — tags/greetings/
-- entry keys live in child tables, so no single expression can build them).
-- unaccent mirrors the old FTS5 unicode61/remove_diacritics tokenizer
-- behavior (no stemming), so old search semantics carry over.
CREATE EXTENSION IF NOT EXISTS unaccent;

-- A dedicated config combining the 'simple' dictionary with unaccent,
-- used for all to_tsquery / ts_headline / to_tsvector calls.
CREATE TEXT SEARCH CONFIGURATION unaccent_simple (COPY = simple);
ALTER TEXT SEARCH CONFIGURATION unaccent_simple
  ALTER MAPPING FOR hword, hword_part, word WITH unaccent, simple;

ALTER TABLE "characters" ADD COLUMN "search_tsv" tsvector;
ALTER TABLE "lorebooks" ADD COLUMN "search_tsv" tsvector;

CREATE INDEX "idx_characters_search_tsv" ON "characters" USING gin ("search_tsv");
CREATE INDEX "idx_lorebooks_search_tsv" ON "lorebooks" USING gin ("search_tsv");