import type { SqlDriver } from './driver';
import { openConnection } from './connection';
import { migrations as bundledMigrations } from './migrations';
import type { Migration } from './migrations';

const SCHEMA_LEDGER_SQL = `
CREATE TABLE IF NOT EXISTS schema_migrations (
  version    INTEGER PRIMARY KEY,
  name       TEXT NOT NULL,
  applied_at TEXT NOT NULL
);
`;

export interface MigrationRunOptions {
  /** UTC ISO-8601 timestamp recorded for this run. Injected: the runner never reads a clock. */
  readonly appliedAt: string;
  /** Override the bundled migrations. Used by tests to exercise failure paths. */
  readonly migrations?: readonly Migration[];
}

/**
 * Apply every pending migration, one transaction per migration, recording each
 * applied version in the `schema_migrations` ledger. A migration that fails is
 * rolled back and rethrown; nothing partial is recorded.
 *
 * The connection must already pass through `openConnection` (see
 * `initializeDatabase`, which does both in order).
 *
 * @returns the versions applied by this call, in order.
 */
export async function runMigrations(
  driver: SqlDriver,
  options: MigrationRunOptions,
): Promise<number[]> {
  await driver.exec(SCHEMA_LEDGER_SQL);

  const appliedRows = await driver.all<{ version: number }>(
    'SELECT version FROM schema_migrations;',
  );
  const applied = new Set(appliedRows.map((row) => row.version));

  const candidates = options.migrations ?? bundledMigrations;
  const seen = new Set<number>();
  for (const migration of candidates) {
    if (seen.has(migration.version)) {
      throw new Error(`duplicate migration version: ${migration.version}`);
    }
    seen.add(migration.version);
  }

  const appliedNow: number[] = [];
  for (const migration of candidates) {
    if (applied.has(migration.version)) {
      continue;
    }
    await driver.exec('BEGIN');
    try {
      await driver.exec(migration.sql);
      await driver.run(
        'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?);',
        [migration.version, migration.name, options.appliedAt],
      );
      await driver.exec('COMMIT');
    } catch (error) {
      await driver.exec('ROLLBACK');
      throw error;
    }
    appliedNow.push(migration.version);
  }
  return appliedNow;
}

/**
 * Full database startup for one connection: enable foreign keys (outside any
 * transaction), then apply pending migrations. Repeatable by construction.
 */
export async function initializeDatabase(
  driver: SqlDriver,
  options: MigrationRunOptions,
): Promise<number[]> {
  await openConnection(driver);
  return runMigrations(driver, options);
}
