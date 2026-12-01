import type { Movement } from '../../domain/balances';
import {
  buildEditWorld,
  movementInputFromEdit,
  type EditableMovement,
  type MovementEdit,
} from '../../domain/movementEdit';
import type { Timestamp } from '../../domain/time';
import {
  validateMovement,
  type CategoryType,
  type LocalDate,
  type ValidationErrorCode,
} from '../../domain/validation';
import type { SqlDriver, SqlParams } from '../driver';
import { listCategories } from './categories';
import { listWallets } from './wallets';

/**
 * Read model for the day-grouped home list (issue #13). The repository is
 * the only place raw SQL appears (§3, §4.2): one SELECT joins the wallets
 * and categories a movement references so callers never issue follow-up
 * queries to render a row.
 */

/** Movement kinds stored by the `movements.type` CHECK constraint. */
export type MovementType = 'income' | 'expense' | 'transfer';

/**
 * One movement exactly as callers receive it: every movement field plus the
 * joined display names. Income/expense rows carry `walletName` and the
 * `categoryName`/`categoryType` pair; transfer rows carry
 * `sourceWalletName`/`destinationWalletName`. Fields that do not apply to
 * the row's type are `null` — never `undefined` — so a row is safe to render
 * without type narrowing.
 */
export interface MovementListRow {
  readonly id: string;
  readonly type: MovementType;
  readonly amount: number;
  readonly date: LocalDate;
  readonly createdAt: Timestamp;
  readonly updatedAt: Timestamp;
  readonly note: string | null;
  readonly walletId: string | null;
  readonly walletName: string | null;
  readonly categoryId: string | null;
  readonly categoryName: string | null;
  readonly categoryType: CategoryType | null;
  readonly sourceWalletId: string | null;
  readonly sourceWalletName: string | null;
  readonly destinationWalletId: string | null;
  readonly destinationWalletName: string | null;
}

/** One joined row in database column order (SQL identifiers, never camelCase). */
interface MovementListRecord {
  readonly id: string;
  readonly type: MovementType;
  readonly amount: number;
  readonly date: string;
  readonly created_at: string;
  readonly updated_at: string;
  readonly note: string | null;
  readonly wallet_id: string | null;
  readonly wallet_name: string | null;
  readonly category_id: string | null;
  readonly category_name: string | null;
  readonly category_type: CategoryType | null;
  readonly source_wallet_id: string | null;
  readonly source_wallet_name: string | null;
  readonly destination_wallet_id: string | null;
  readonly destination_wallet_name: string | null;
}

/**
 * Map one SQL record to the camelCase read model. `?? null` normalises any
 * absent value, so callers always see `null` for a missing joined name or an
 * inapplicable column.
 */
function toMovementListRow(record: MovementListRecord): MovementListRow {
  return {
    id: record.id,
    type: record.type,
    amount: record.amount,
    date: record.date,
    createdAt: record.created_at,
    updatedAt: record.updated_at,
    note: record.note ?? null,
    walletId: record.wallet_id ?? null,
    walletName: record.wallet_name ?? null,
    categoryId: record.category_id ?? null,
    categoryName: record.category_name ?? null,
    categoryType: record.category_type ?? null,
    sourceWalletId: record.source_wallet_id ?? null,
    sourceWalletName: record.source_wallet_name ?? null,
    destinationWalletId: record.destination_wallet_id ?? null,
    destinationWalletName: record.destination_wallet_name ?? null,
  };
}

/**
 * Every movement with its joined wallet/category names (issue #13).
 *
 * The four LEFT JOINs keep archived wallets and categories addressable —
 * history must still render their names (invariant 11) — while income and
 * expense rows resolve their single wallet/category and transfer rows
 * resolve both participant wallets. No category or wallet exists for a
 * transfer, so its left joins yield `null` by construction.
 *
 * `ORDER BY date DESC, created_at DESC, id DESC` mirrors `sortMovements`
 * (docs/domain-model.md §4.7) read newest-first: the latest local day first,
 * then the most recently created row inside a day, with the movement id as
 * the stable tie-breaker. Timestamps are UTC ISO-8601 text, so lexicographic
 * order is chronological order.
 *
 * Raw SQL never leaves this repository; the returned rows are the shape the
 * grouping helper and the home screen consume.
 */
export async function listMovements(driver: SqlDriver): Promise<MovementListRow[]> {
  const records = await driver.all<MovementListRecord>(
    `SELECT
       m.id,
       m.type,
       m.amount,
       m.date,
       m.created_at,
       m.updated_at,
       m.note,
       m.wallet_id,
       w.name AS wallet_name,
       m.category_id,
       c.name AS category_name,
       c.type AS category_type,
       m.source_wallet_id,
       sw.name AS source_wallet_name,
       m.destination_wallet_id,
       dw.name AS destination_wallet_name
     FROM movements AS m
     LEFT JOIN wallets AS w ON w.id = m.wallet_id
     LEFT JOIN categories AS c ON c.id = m.category_id
     LEFT JOIN wallets AS sw ON sw.id = m.source_wallet_id
     LEFT JOIN wallets AS dw ON dw.id = m.destination_wallet_id
     ORDER BY m.date DESC, m.created_at DESC, m.id DESC;`,
  );
  return records.map(toMovementListRow);
}

/**
 * Map one joined list row back to the domain {@link Movement} union, so the
 * management screen can hand rows to `computeBalance` (§6) without a second
 * query. Schema `CHECK`s guarantee the ids exist for the row's type; a row
 * that violates that invariant is a programming error and throws rather than
 * fabricating a movement.
 */
export function toDomainMovement(row: MovementListRow): Movement {
  const base = {
    id: row.id,
    amount: row.amount,
    date: row.date,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    note: row.note ?? undefined,
  };
  if (row.type === 'transfer') {
    if (row.sourceWalletId === null || row.destinationWalletId === null) {
      throw new Error(`toDomainMovement: transfer "${row.id}" is missing wallet ids`);
    }
    return {
      ...base,
      type: 'transfer',
      sourceWalletId: row.sourceWalletId,
      destinationWalletId: row.destinationWalletId,
    };
  }
  if (row.walletId === null || row.categoryId === null) {
    throw new Error(`toDomainMovement: ${row.type} "${row.id}" is missing wallet or category id`);
  }
  return { ...base, type: row.type, walletId: row.walletId, categoryId: row.categoryId };
}

/**
 * Raised when an edit fails domain validation. It carries the machine
 * readable {@link ValidationErrorCode} only; the presentation layer maps
 * the code to French through `frenchStrings.validationErrors`, keeping the
 * repository language-free (same pattern as `WalletValidationError`).
 */
export class MovementValidationError extends Error {
  readonly code: ValidationErrorCode;

  constructor(code: ValidationErrorCode) {
    super(`movement repository: validation failed: ${code}`);
    this.name = 'MovementValidationError';
    this.code = code;
  }
}

/** One movement row in database column order (SQL identifiers, never camelCase). */
interface MovementEditRecord {
  readonly id: string;
  readonly type: MovementType;
  readonly amount: number;
  readonly date: string;
  readonly note: string | null;
  readonly wallet_id: string | null;
  readonly category_id: string | null;
  readonly source_wallet_id: string | null;
  readonly destination_wallet_id: string | null;
}

/** Map the stored row to the camelCase shape the edit domain consumes. */
function toEditableMovement(record: MovementEditRecord): EditableMovement {
  return {
    type: record.type,
    amount: record.amount,
    date: record.date,
    note: record.note ?? null,
    walletId: record.wallet_id ?? null,
    categoryId: record.category_id ?? null,
    sourceWalletId: record.source_wallet_id ?? null,
    destinationWalletId: record.destination_wallet_id ?? null,
  };
}

/**
 * Apply one movement edit (issue #14). A validated operation only — the
 * repository never exposes raw SQL (§3, §4.2).
 *
 * The stored row decides everything the payload may not: its `type` is read
 * from the database and never written back (the type is immutable on
 * edit), and `created_at` is not part of the UPDATE, so only `updated_at`
 * moves to the injected `updatedAt`. Validation runs first, through the
 * same `validateMovement` creation uses — amount rules, no future date
 * against the injected `today`, and both opening dates of a transfer
 * (§4.4) — with a world built from `listWallets`/`listCategories` where a
 * reference the edit does not change keeps its archived item addressable
 * (§4.11) while a newly selected archived item fails with
 * `wallet_archived`/`category_archived`.
 *
 * @throws {MovementValidationError} when domain validation fails;
 *   a plain `Error` when no movement matches `movementId`, when the payload
 *   shape does not match the stored type, or when the update does not
 *   affect exactly one row.
 */
export async function updateMovement(
  driver: SqlDriver,
  movementId: string,
  edit: MovementEdit,
  today: LocalDate,
  updatedAt: Timestamp,
): Promise<void> {
  const record = await driver.get<MovementEditRecord>(
    `SELECT
       id, type, amount, date, note, wallet_id, category_id,
       source_wallet_id, destination_wallet_id
     FROM movements
     WHERE id = ?;`,
    [movementId],
  );
  if (record === undefined) {
    throw new Error(`updateMovement: movement not found: ${movementId}`);
  }
  const stored = toEditableMovement(record);
  // The type comes from the row, never from the payload: an edit can never
  // change it, and a payload shaped for another type refuses outright.
  const movement = movementInputFromEdit(stored.type, edit);
  const [wallets, categories] = await Promise.all([listWallets(driver), listCategories(driver)]);
  const world = buildEditWorld(wallets, categories, stored, movement);
  const validation = validateMovement(movement, world, today);
  if (!validation.ok) {
    throw new MovementValidationError(validation.code);
  }

  const params: SqlParams =
    movement.type === 'transfer'
      ? [
          movement.amount,
          movement.date,
          edit.note,
          movement.sourceWalletId,
          movement.destinationWalletId,
          updatedAt,
          movementId,
        ]
      : [
          movement.amount,
          movement.date,
          edit.note,
          movement.walletId,
          movement.categoryId,
          updatedAt,
          movementId,
        ];
  const result =
    movement.type === 'transfer'
      ? await driver.run(
          'UPDATE movements SET amount = ?, date = ?, note = ?, source_wallet_id = ?, destination_wallet_id = ?, updated_at = ? WHERE id = ?;',
          params,
        )
      : await driver.run(
          'UPDATE movements SET amount = ?, date = ?, note = ?, wallet_id = ?, category_id = ?, updated_at = ? WHERE id = ?;',
          params,
        );
  if (result.changes !== 1) {
    throw new Error(`updateMovement: update failed for movement: ${movementId}`);
  }
}

/**
 * Permanently delete one movement (issue #14): a hard delete — the row is
 * removed, no undo exists, and only that row is touched; unrelated
 * movements keep their ids and timestamps because the statement filters on
 * the primary key.
 *
 * @throws a plain `Error` when no movement matches `movementId`, or when
 *   the delete does not affect exactly one row.
 */
export async function deleteMovement(driver: SqlDriver, movementId: string): Promise<void> {
  const current = await driver.get<{ id: string }>('SELECT id FROM movements WHERE id = ?;', [
    movementId,
  ]);
  if (current === undefined) {
    throw new Error(`deleteMovement: movement not found: ${movementId}`);
  }
  const result = await driver.run('DELETE FROM movements WHERE id = ?;', [movementId]);
  if (result.changes !== 1) {
    throw new Error(`deleteMovement: delete failed for movement: ${movementId}`);
  }
}
