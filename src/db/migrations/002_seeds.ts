import type { Migration } from './types';

/**
 * Migration 002: seeds ledger (issue #37).
 *
 * A tiny name → timestamp table recording which code seeds have been applied
 * to this database. The migration only creates the table: the marker row is
 * written by the seeding code, inside the same transaction as the rows it
 * guards, so a seed either fully applies (categories + marker) or leaves no
 * trace at all.
 */
export const migration002: Migration = {
  version: 2,
  name: 'seeds_ledger',
  sql: `
CREATE TABLE seeds (
  name       TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL
);
`,
};
