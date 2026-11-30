import type { Movement } from '../../domain/balances';
import type { CategoryType, LocalDate } from '../../domain/validation';
import type { Timestamp } from '../../domain/time';
import type { SqlDriver } from '../driver';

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
