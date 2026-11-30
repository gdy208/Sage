import type { SqlDriver } from './driver';

/**
 * Every connection in Sage passes through this function.
 *
 * `PRAGMA foreign_keys = ON` is connection-local and cannot run inside a
 * transaction, so it is applied here, before `runMigrations` opens its
 * per-migration transaction. Without it SQLite silently ignores every
 * `ON DELETE RESTRICT` clause in the schema, and archiving or deleting a
 * wallet could drop the movements that reference it.
 *
 * @returns the same driver, for `const driver = await openConnection(...)`.
 */
export async function openConnection(driver: SqlDriver): Promise<SqlDriver> {
  await driver.exec('PRAGMA foreign_keys = ON;');
  return driver;
}
