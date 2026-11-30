import type { Timestamp } from '../../domain/time';
import type { SqlDriver, SqlParams } from '../driver';

/** Wallet fields a caller may edit through this repository. */
export interface WalletEdit {
  readonly name?: string;
  readonly emoji?: string;
}

/** Identifier allowlist: SQL column names never derive from user input. */
const WRITABLE_COLUMNS: Readonly<Record<keyof WalletEdit, string>> = {
  name: 'name',
  emoji: 'emoji',
};

/**
 * Apply a wallet edit and stamp `updated_at` in the same statement, so an
 * edit cannot persist without its timestamp. This is the only write path for
 * wallet rows: repositories expose validated operations, never raw SQL.
 *
 * @param updatedAt UTC ISO-8601 timestamp injected by the caller.
 * @throws when nothing is edited, or when no wallet matches `walletId`.
 */
export async function updateWallet(
  driver: SqlDriver,
  walletId: string,
  edit: WalletEdit,
  updatedAt: Timestamp,
): Promise<void> {
  const fields = (Object.keys(WRITABLE_COLUMNS) as (keyof WalletEdit)[]).filter(
    (field) => edit[field] !== undefined,
  );
  if (fields.length === 0) {
    throw new Error('updateWallet: nothing to update');
  }

  const assignments = fields.map((field) => `${WRITABLE_COLUMNS[field]} = ?`).join(', ');
  const params: SqlParams = [...fields.map((field) => edit[field] as string), updatedAt, walletId];
  const result = await driver.run(
    `UPDATE wallets SET ${assignments}, updated_at = ? WHERE id = ?;`,
    params,
  );
  if (result.changes !== 1) {
    throw new Error(`updateWallet: wallet not found: ${walletId}`);
  }
}
