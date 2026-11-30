/** One versioned schema migration. `sql` may contain several statements. */
export interface Migration {
  /** Monotonic version. Never edit a migration that has shipped: add a new file. */
  readonly version: number;
  /** Short machine-readable name recorded in the schema ledger. */
  readonly name: string;
  readonly sql: string;
}
