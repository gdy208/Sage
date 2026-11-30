/**
 * Minimal SQL driver contract shared by the running app (expo-sqlite) and the
 * test suite (node:sqlite). Migrations, connections and repositories depend on
 * this interface only, so the same SQL runs unchanged on both backends.
 */
export type SqlValue = string | number | null | Uint8Array;

export type SqlParams = SqlValue[];

export interface SqlRunResult {
  readonly changes: number;
}

export interface SqlDriver {
  /** Execute one or more statements that return no rows. */
  exec(sql: string): Promise<void>;
  /** Run a query and return every row. */
  all<T = Record<string, unknown>>(sql: string, params?: SqlParams): Promise<T[]>;
  /** Run a query and return the first row, or undefined when empty. */
  get<T = Record<string, unknown>>(sql: string, params?: SqlParams): Promise<T | undefined>;
  /** Execute one statement with parameters and report affected rows. */
  run(sql: string, params?: SqlParams): Promise<SqlRunResult>;
  /** Close the underlying connection. */
  close(): Promise<void>;
}
