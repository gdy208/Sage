import type { Wallet } from '../../domain/balances';
import { newId, type IdGenerator } from '../../domain/ids';
import type { Timestamp } from '../../domain/time';
import {
  validateLocalDate,
  validateOpeningAmount,
  type LocalDate,
  type ValidationErrorCode,
} from '../../domain/validation';
import type { SqlDriver, SqlParams } from '../driver';

/** Wallet fields a caller may edit through this repository. */
export interface WalletEdit {
  readonly name?: string;
  readonly emoji?: string;
}

/**
 * Raised by {@link deleteWallet} when at least one movement references the
 * wallet (docs/domain-model.md §4.12: a used wallet is archived, never
 * deleted). It carries no French text: the presentation layer maps the error
 * to its refusal message through `frenchStrings.manage`, keeping
 * repositories language-free.
 */
export class WalletInUseError extends Error {
  constructor(walletId: string) {
    super(`deleteWallet: wallet is referenced by movements: ${walletId}`);
    this.name = 'WalletInUseError';
  }
}

/** A wallet exactly as a caller supplies it to {@link createWallet}. */
export interface NewWallet {
  readonly name: string;
  readonly emoji: string;
  readonly openingAmount: number;
  readonly openingDate: LocalDate;
}

/** One wallet row in database column order (SQL identifiers, never camelCase). */
interface WalletRecord {
  readonly id: string;
  readonly name: string;
  readonly emoji: string;
  readonly opening_amount: number;
  readonly opening_date: string;
  readonly archived_at: string | null;
}

/**
 * Raised when a write fails domain validation. It carries the machine
 * machine-readable {@link ValidationErrorCode} only; the presentation layer
 * maps the code to French through `frenchStrings.validationErrors`, keeping
 * repositories language-free.
 */
export class WalletValidationError extends Error {
  readonly code: ValidationErrorCode;

  constructor(code: ValidationErrorCode) {
    super(`wallet repository: validation failed: ${code}`);
    this.name = 'WalletValidationError';
    this.code = code;
  }
}

/**
 * Insert one wallet. A validated operation only — the repository never
 * exposes raw SQL (§3, §4.2).
 *
 * `validateOpeningAmount` and `validateLocalDate` run before the database is
 * touched; `created_at` and `updated_at` are both stamped from the injected
 * `now`, so no write ever reads the system clock. The id comes from
 * `generateId`, which defaults to the app's `expo-crypto` UUID generator;
 * tests inject a deterministic one so the native module never loads.
 *
 * @returns the generated wallet id.
 * @throws {WalletValidationError} when the opening amount or the opening
 *   date is invalid; a plain `Error` when the name or emoji is empty, or when
 *   the insert does not affect exactly one row.
 */
export async function createWallet(
  driver: SqlDriver,
  wallet: NewWallet,
  now: Timestamp,
  generateId: IdGenerator = newId,
): Promise<string> {
  const amountCheck = validateOpeningAmount(wallet.openingAmount);
  if (!amountCheck.ok) {
    throw new WalletValidationError(amountCheck.code);
  }
  const dateCheck = validateLocalDate(wallet.openingDate);
  if (!dateCheck.ok) {
    throw new WalletValidationError(dateCheck.code);
  }
  if (wallet.name.trim() === '') {
    throw new Error('createWallet: name must not be empty');
  }
  if (wallet.emoji.trim() === '') {
    throw new Error('createWallet: emoji must not be empty');
  }

  const id = generateId();
  const result = await driver.run(
    'INSERT INTO wallets (id, name, emoji, opening_amount, opening_date, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?);',
    [id, wallet.name, wallet.emoji, wallet.openingAmount, wallet.openingDate, now, now],
  );
  if (result.changes !== 1) {
    throw new Error(`createWallet: insert failed for wallet: ${id}`);
  }
  return id;
}

/**
 * Every wallet, in insertion order, mapped to the domain shape the balance
 * functions consume. `archived_at` is normalised to `null` for active
 * wallets, so callers never receive `undefined`.
 *
 * `ORDER BY rowid` is SQLite's insertion order for this table; `created_at`
 * alone cannot order rows stamped within the same millisecond.
 */
export async function listWallets(driver: SqlDriver): Promise<Wallet[]> {
  const rows = await driver.all<WalletRecord>(
    'SELECT id, name, emoji, opening_amount, opening_date, archived_at FROM wallets ORDER BY rowid;',
  );
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    emoji: row.emoji,
    openingAmount: row.opening_amount,
    openingDate: row.opening_date,
    archivedAt: row.archived_at ?? null,
  }));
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

/**
 * Archive one wallet: stamp `archived_at` and `updated_at` with the injected
 * `now` in the same statement (§4.15: archiving never changes the computed
 * balance, and no write reads the system clock). An archived wallet stays
 * addressable by existing movements but cannot receive new ones (§4.11).
 *
 * @throws a plain `Error` when no wallet matches `walletId`, or when the
 *   wallet is already archived.
 */
export async function archiveWallet(
  driver: SqlDriver,
  walletId: string,
  now: Timestamp,
): Promise<void> {
  const current = await driver.get<{ archived_at: string | null }>(
    'SELECT archived_at FROM wallets WHERE id = ?;',
    [walletId],
  );
  if (current === undefined) {
    throw new Error(`archiveWallet: wallet not found: ${walletId}`);
  }
  if (current.archived_at !== null) {
    throw new Error(`archiveWallet: wallet already archived: ${walletId}`);
  }
  const result = await driver.run(
    'UPDATE wallets SET archived_at = ?, updated_at = ? WHERE id = ?;',
    [now, now, walletId],
  );
  if (result.changes !== 1) {
    throw new Error(`archiveWallet: archive failed for wallet: ${walletId}`);
  }
}

/**
 * Restore an archived wallet: clear `archived_at` and stamp `updated_at`
 * with the injected `now`, making the wallet selectable for new movements
 * again (§4.11).
 *
 * @throws a plain `Error` when no wallet matches `walletId`, or when the
 *   wallet is already active.
 */
export async function restoreWallet(
  driver: SqlDriver,
  walletId: string,
  now: Timestamp,
): Promise<void> {
  const current = await driver.get<{ archived_at: string | null }>(
    'SELECT archived_at FROM wallets WHERE id = ?;',
    [walletId],
  );
  if (current === undefined) {
    throw new Error(`restoreWallet: wallet not found: ${walletId}`);
  }
  if (current.archived_at === null) {
    throw new Error(`restoreWallet: wallet already active: ${walletId}`);
  }
  const result = await driver.run(
    'UPDATE wallets SET archived_at = NULL, updated_at = ? WHERE id = ?;',
    [now, walletId],
  );
  if (result.changes !== 1) {
    throw new Error(`restoreWallet: restore failed for wallet: ${walletId}`);
  }
}

/**
 * Permanently delete one wallet, allowed only while it is unused (§4.12):
 * a wallet referenced by any movement — as its `wallet_id`, as a transfer
 * `source_wallet_id` or as a transfer `destination_wallet_id` — must be
 * archived instead of deleted, and this function refuses with
 * {@link WalletInUseError} before touching the row.
 *
 * @throws a plain `Error` when no wallet matches `walletId`;
 *   {@link WalletInUseError} when movements reference it.
 */
export async function deleteWallet(driver: SqlDriver, walletId: string): Promise<void> {
  const wallet = await driver.get<{ id: string }>('SELECT id FROM wallets WHERE id = ?;', [
    walletId,
  ]);
  if (wallet === undefined) {
    throw new Error(`deleteWallet: wallet not found: ${walletId}`);
  }
  const usage = await driver.get<{ used: number }>(
    'SELECT EXISTS(SELECT 1 FROM movements WHERE wallet_id = ? OR source_wallet_id = ? OR destination_wallet_id = ?) AS used;',
    [walletId, walletId, walletId],
  );
  if (usage !== undefined && usage.used !== 0) {
    throw new WalletInUseError(walletId);
  }
  const result = await driver.run('DELETE FROM wallets WHERE id = ?;', [walletId]);
  if (result.changes !== 1) {
    throw new Error(`deleteWallet: delete failed for wallet: ${walletId}`);
  }
}
