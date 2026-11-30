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

/**
 * Raised by {@link deleteCategory} when at least one movement references the
 * category (docs/domain-model.md §4.12: a used category is archived, never
 * deleted). Mapped to its French refusal in the presentation layer through
 * `frenchStrings.manage`, so the repository stays language-free.
 */
export class CategoryInUseError extends Error {
  constructor(categoryId: string) {
    super(`deleteCategory: category is referenced by movements: ${categoryId}`);
    this.name = 'CategoryInUseError';
  }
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

/**
 * Archive one category: stamp `archived_at` and `updated_at` with the
 * injected `now` in the same statement. An archived category stays
 * addressable by existing movements but cannot be selected for new ones
 * (§4.11), and archiving never rewrites history (§4.21).
 *
 * @throws a plain `Error` when no category matches `categoryId`, or when the
 *   category is already archived.
 */
export async function archiveCategory(
  driver: SqlDriver,
  categoryId: string,
  now: Timestamp,
): Promise<void> {
  const current = await driver.get<{ archived_at: string | null }>(
    'SELECT archived_at FROM categories WHERE id = ?;',
    [categoryId],
  );
  if (current === undefined) {
    throw new Error(`archiveCategory: category not found: ${categoryId}`);
  }
  if (current.archived_at !== null) {
    throw new Error(`archiveCategory: category already archived: ${categoryId}`);
  }
  const result = await driver.run(
    'UPDATE categories SET archived_at = ?, updated_at = ? WHERE id = ?;',
    [now, now, categoryId],
  );
  if (result.changes !== 1) {
    throw new Error(`archiveCategory: archive failed for category: ${categoryId}`);
  }
}

/**
 * Restore an archived category: clear `archived_at` and stamp `updated_at`
 * with the injected `now`, making the category selectable for new movements
 * again (§4.11).
 *
 * @throws a plain `Error` when no category matches `categoryId`, or when the
 *   category is already active.
 */
export async function restoreCategory(
  driver: SqlDriver,
  categoryId: string,
  now: Timestamp,
): Promise<void> {
  const current = await driver.get<{ archived_at: string | null }>(
    'SELECT archived_at FROM categories WHERE id = ?;',
    [categoryId],
  );
  if (current === undefined) {
    throw new Error(`restoreCategory: category not found: ${categoryId}`);
  }
  if (current.archived_at === null) {
    throw new Error(`restoreCategory: category already active: ${categoryId}`);
  }
  const result = await driver.run(
    'UPDATE categories SET archived_at = NULL, updated_at = ? WHERE id = ?;',
    [now, categoryId],
  );
  if (result.changes !== 1) {
    throw new Error(`restoreCategory: restore failed for category: ${categoryId}`);
  }
}

/**
 * Permanently delete one category, allowed only while it is unused (§4.12):
 * a category referenced by any movement must be archived instead of deleted,
 * and this function refuses with {@link CategoryInUseError} before touching
 * the row.
 *
 * @throws a plain `Error` when no category matches `categoryId`;
 *   {@link CategoryInUseError} when movements reference it.
 */
export async function deleteCategory(driver: SqlDriver, categoryId: string): Promise<void> {
  const category = await driver.get<{ id: string }>('SELECT id FROM categories WHERE id = ?;', [
    categoryId,
  ]);
  if (category === undefined) {
    throw new Error(`deleteCategory: category not found: ${categoryId}`);
  }
  const usage = await driver.get<{ used: number }>(
    'SELECT EXISTS(SELECT 1 FROM movements WHERE category_id = ?) AS used;',
    [categoryId],
  );
  if (usage !== undefined && usage.used !== 0) {
    throw new CategoryInUseError(categoryId);
  }
  const result = await driver.run('DELETE FROM categories WHERE id = ?;', [categoryId]);
  if (result.changes !== 1) {
    throw new Error(`deleteCategory: delete failed for category: ${categoryId}`);
  }
}

/** Writable text columns: fixed literals, never derived from user input. */
const TEXT_COLUMNS = {
  name: 'name',
  emoji: 'emoji',
} as const satisfies Record<'name' | 'emoji', string>;

/**
 * Write one text column and stamp `updated_at` in the same statement, so an
 * edit cannot persist without its timestamp. The `value` is checked for
 * blankness before the database is touched; callers hand it the trimmed
 * value they received from the sheet layer.
 *
 * @throws a plain `Error` when `value` is blank, or when no category matches
 *   `categoryId`.
 */
async function updateCategoryText(
  driver: SqlDriver,
  column: keyof typeof TEXT_COLUMNS,
  categoryId: string,
  value: string,
  now: Timestamp,
  operation: string,
): Promise<void> {
  if (value.trim() === '') {
    throw new Error(`${operation}: ${column} must not be empty`);
  }
  const result = await driver.run(
    `UPDATE categories SET ${TEXT_COLUMNS[column]} = ?, updated_at = ? WHERE id = ?;`,
    [value, now, categoryId],
  );
  if (result.changes !== 1) {
    throw new Error(`${operation}: category not found: ${categoryId}`);
  }
}

/**
 * Rename one category: name only, preserving its id and its `type` (§4.13 —
 * the kind is immutable and no repository operation writes that column).
 * Stamps `updated_at` from the injected `now`.
 *
 * @throws a plain `Error` when `name` is blank, or when no category matches
 *   `categoryId`.
 */
export async function renameCategory(
  driver: SqlDriver,
  categoryId: string,
  name: string,
  now: Timestamp,
): Promise<void> {
  await updateCategoryText(driver, 'name', categoryId, name, now, 'renameCategory');
}

/**
 * Change one category's emoji: emoji only, preserving its id and its `type`
 * (§4.13). Stamps `updated_at` from the injected `now`.
 *
 * @throws a plain `Error` when `emoji` is blank, or when no category matches
 *   `categoryId`.
 */
export async function setCategoryEmoji(
  driver: SqlDriver,
  categoryId: string,
  emoji: string,
  now: Timestamp,
): Promise<void> {
  await updateCategoryText(driver, 'emoji', categoryId, emoji, now, 'setCategoryEmoji');
}
