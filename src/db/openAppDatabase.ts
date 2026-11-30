import { openDatabaseAsync } from 'expo-sqlite';

import { toIsoTimestamp } from '../domain/time';
import type { SqlDriver } from './driver';
import { createExpoDriver } from './drivers/expo';
import { initializeDatabase } from './migrate';

export const DEFAULT_DATABASE_NAME = 'sage.db';

/**
 * Application entry point for local storage: open the SQLite file, enable
 * foreign keys through `openConnection`, and apply pending migrations.
 * Not covered by Jest (native module); exercised by the manual device run
 * required before closing issue #7.
 */
export async function openAppDatabase(databaseName: string = DEFAULT_DATABASE_NAME): Promise<SqlDriver> {
  const database = await openDatabaseAsync(databaseName);
  const driver = createExpoDriver(database);
  await initializeDatabase(driver, { appliedAt: toIsoTimestamp(new Date()) });
  return driver;
}
