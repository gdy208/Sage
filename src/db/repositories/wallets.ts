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
