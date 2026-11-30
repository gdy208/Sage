import { newId, type IdGenerator } from '../../domain/ids';
import type { Timestamp } from '../../domain/time';
import type { CategoryType } from '../../domain/validation';
import type { SqlDriver } from '../driver';

/**
 * A category exactly as a caller supplies it to {@link createCategory}.
 * `type` is checked by the database `CHECK` and pinned by
 * {@link CategoryType}, so no runtime kind validation is needed here.
 */
export interface NewCategory {
  readonly type: CategoryType;
  readonly name: string;
  readonly emoji: string;
}

/**
 * One category exactly as callers receive it, mirroring
 * docs/domain-model.md §5. `archived_at` is normalised to `null` for active
 * categories, so callers never receive `undefined`.
 */
export interface Category {
  readonly id: string;
  readonly type: CategoryType;
  readonly name: string;
  readonly emoji: string;
  readonly archivedAt: Timestamp | null;
}

/** One category row in database column order (SQL identifiers, never camelCase). */
interface CategoryRecord {
  readonly id: string;
  readonly type: CategoryType;
  readonly name: string;
  readonly emoji: string;
  readonly archived_at: string | null;
}

/**
 * Insert one category. A validated operation only — the repository never
 * exposes raw SQL (§3, §4.2), mirroring `createWallet` in `wallets.ts`.
 *
 * The name and emoji are checked before the database is touched;
 * `created_at` and `updated_at` are both stamped from the injected `now`,
 * so no write ever reads the system clock. The id comes from `generateId`,
 * which defaults to the app's `expo-crypto` UUID generator; tests inject a
 * deterministic one so the native module never loads.
 *
 * @returns the generated category id.
 * @throws a plain `Error` when the name or emoji is empty, or when the
 *   insert does not affect exactly one row.
 */
export async function createCategory(
  driver: SqlDriver,
  category: NewCategory,
  now: Timestamp,
  generateId: IdGenerator = newId,
): Promise<string> {
  if (category.name.trim() === '') {
    throw new Error('createCategory: name must not be empty');
  }
  if (category.emoji.trim() === '') {
    throw new Error('createCategory: emoji must not be empty');
  }

  const id = generateId();
  const result = await driver.run(
    'INSERT INTO categories (id, type, name, emoji, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?);',
    [id, category.type, category.name, category.emoji, now, now],
  );
  if (result.changes !== 1) {
    throw new Error(`createCategory: insert failed for category: ${id}`);
  }
  return id;
}

/**
 * Every category, in insertion order, mapped to the domain shape callers
 * consume. `ORDER BY rowid` is SQLite's insertion order for this table;
 * `created_at` alone cannot order rows stamped within the same millisecond
 * (for example the nine categories seeded in one transaction).
 */
export async function listCategories(driver: SqlDriver): Promise<Category[]> {
  const rows = await driver.all<CategoryRecord>(
    'SELECT id, type, name, emoji, archived_at FROM categories ORDER BY rowid;',
  );
  return rows.map((row) => ({
    id: row.id,
    type: row.type,
    name: row.name,
    emoji: row.emoji,
    archivedAt: row.archived_at ?? null,
  }));
}
