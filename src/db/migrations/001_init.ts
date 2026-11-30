import type { Migration } from './types';

/**
 * Migration 001: initial schema.
 *
 * Shape follows docs/domain-model.md §5: integer FCFA amounts with a
 * `typeof()` guard, local `YYYY-MM-DD` date text, archive state as a nullable
 * `archived_at` timestamp (the boolean is derived in code only), `type`
 * columns on categories and movements, and no stored derived balance.
 */
export const migration001: Migration = {
  version: 1,
  name: 'init',
  sql: `
CREATE TABLE wallets (
  id              TEXT PRIMARY KEY,
  name            TEXT NOT NULL,
  emoji           TEXT NOT NULL,
  opening_amount  INTEGER NOT NULL CHECK(typeof(opening_amount) = 'integer' AND opening_amount >= 0),
  opening_date    TEXT NOT NULL,
  archived_at     TEXT,
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL
);

CREATE TABLE categories (
  id          TEXT PRIMARY KEY,
  type        TEXT NOT NULL CHECK(type IN ('income', 'expense')),
  name        TEXT NOT NULL,
  emoji       TEXT NOT NULL,
  archived_at TEXT,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);

CREATE TABLE movements (
  id                    TEXT PRIMARY KEY,
  type                  TEXT NOT NULL CHECK(type IN ('income', 'expense', 'transfer')),
  amount                INTEGER NOT NULL CHECK(typeof(amount) = 'integer' AND amount > 0),
  date                  TEXT NOT NULL,
  created_at            TEXT NOT NULL,
  updated_at            TEXT NOT NULL,
  note                  TEXT CHECK(note IS NULL OR length(note) <= 200),
  wallet_id             TEXT REFERENCES wallets(id) ON DELETE RESTRICT,
  category_id           TEXT REFERENCES categories(id) ON DELETE RESTRICT,
  source_wallet_id      TEXT REFERENCES wallets(id) ON DELETE RESTRICT,
  destination_wallet_id TEXT REFERENCES wallets(id) ON DELETE RESTRICT,
  CHECK (
    (type IN ('income', 'expense')
      AND wallet_id IS NOT NULL
      AND category_id IS NOT NULL
      AND source_wallet_id IS NULL
      AND destination_wallet_id IS NULL)
    OR
    (type = 'transfer'
      AND wallet_id IS NULL
      AND category_id IS NULL
      AND source_wallet_id IS NOT NULL
      AND destination_wallet_id IS NOT NULL
      AND source_wallet_id <> destination_wallet_id)
  )
);

-- Query patterns documented in docs/domain-model.md §6: balance per wallet,
-- transfers sent/received, category breakdown (issue #17), day-grouped list
-- (issue #13).
CREATE INDEX idx_movements_wallet_date      ON movements(wallet_id, date);
CREATE INDEX idx_movements_source_date      ON movements(source_wallet_id, date);
CREATE INDEX idx_movements_destination_date ON movements(destination_wallet_id, date);
CREATE INDEX idx_movements_category_date    ON movements(category_id, date);
CREATE INDEX idx_movements_date_created     ON movements(date, created_at);
`,
};
