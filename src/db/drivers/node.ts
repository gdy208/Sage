import type { SqlDriver, SqlParams, SqlRunResult } from '../driver';

/** Surface of `node:sqlite`'s StatementSync used by this driver. */
export interface NodeSqliteStatement {
  run(...params: SqlParams): { changes: number | bigint };
  get(...params: SqlParams): unknown;
  all(...params: SqlParams): unknown[];
}

/** Surface of `node:sqlite`'s DatabaseSync used by this driver. */
export interface NodeSqliteDatabase {
  exec(sql: string): void;
  prepare(sql: string): NodeSqliteStatement;
  close(): void;
}

/**
 * Driver over a `node:sqlite` connection. Statements are synchronous, so each
 * method runs to completion before its promise resolves.
 */
export function createNodeDriver(database: NodeSqliteDatabase): SqlDriver {
  return {
    async exec(sql: string): Promise<void> {
      database.exec(sql);
    },
    async all<T>(sql: string, params: SqlParams = []): Promise<T[]> {
      return database.prepare(sql).all(...params) as unknown as T[];
    },
    async get<T>(sql: string, params: SqlParams = []): Promise<T | undefined> {
      return database.prepare(sql).get(...params) as unknown as T | undefined;
    },
    async run(sql: string, params: SqlParams = []): Promise<SqlRunResult> {
      const result = database.prepare(sql).run(...params);
      return { changes: Number(result.changes) };
    },
    async close(): Promise<void> {
      database.close();
    },
  };
}

/**
 * Test-only connection: an in-memory SQLite database driven by the built-in
 * `node:sqlite` module (Node >= 22.5, enforced by scripts/check-node-version.js).
 * Application code never imports this module.
 */
export function openMemoryDriver(): SqlDriver {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite');
  return createNodeDriver(new DatabaseSync(':memory:'));
}
