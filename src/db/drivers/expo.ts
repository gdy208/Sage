import type { SQLiteBindValue, SQLiteDatabase } from 'expo-sqlite';

import type { SqlDriver, SqlParams, SqlRunResult } from '../driver';

/**
 * Driver over the expo-sqlite connection used by the running app.
 * Native execution is only exercised by a manual device run; the Jest suite
 * covers the same SQL through the node:sqlite driver.
 */
export function createExpoDriver(database: SQLiteDatabase): SqlDriver {
  return {
    exec(sql: string): Promise<void> {
      return database.execAsync(sql);
    },
    all<T>(sql: string, params: SqlParams = []): Promise<T[]> {
      return database.getAllAsync<T>(sql, params as SQLiteBindValue[]);
    },
    async get<T>(sql: string, params: SqlParams = []): Promise<T | undefined> {
      const row = await database.getFirstAsync<T>(sql, params as SQLiteBindValue[]);
      return row ?? undefined;
    },
    async run(sql: string, params: SqlParams = []): Promise<SqlRunResult> {
      const result = await database.runAsync(sql, params as SQLiteBindValue[]);
      return { changes: result.changes };
    },
    close(): Promise<void> {
      return database.closeAsync();
    },
  };
}
