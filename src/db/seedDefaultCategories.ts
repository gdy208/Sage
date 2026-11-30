import { newId, type IdGenerator } from '../domain/ids';
import type { Timestamp } from '../domain/time';
import type { CategoryType } from '../domain/validation';
import { frenchStrings } from '../strings/fr';
import type { SqlDriver } from './driver';
import { createCategory } from './repositories/categories';

/**
 * Default categories seeded on first launch (issue #37).
 *
 * Names are read from `src/strings/fr.ts` through stable keys — French never
 * appears in this module, in SQL, or in any branch. Emojis are chosen here,
 * in code. `Divers` exists in both kinds, so names are not unique across
 * kinds (docs/domain-model.md §8: no `UNIQUE` constraint on names).
 */
interface SeedCategory {
  readonly type: CategoryType;
  readonly name: string;
  readonly emoji: string;
}

const SEED_CATEGORIES: readonly SeedCategory[] = [
  { type: 'expense', name: frenchStrings.defaultCategories.expense.food, emoji: '🍞' },
  { type: 'expense', name: frenchStrings.defaultCategories.expense.transport, emoji: '🚌' },
  { type: 'expense', name: frenchStrings.defaultCategories.expense.housing, emoji: '🏠' },
  { type: 'expense', name: frenchStrings.defaultCategories.expense.fees, emoji: '🧾' },
  { type: 'expense', name: frenchStrings.defaultCategories.expense.misc, emoji: '🎯' },
  { type: 'income', name: frenchStrings.defaultCategories.income.salary, emoji: '💼' },
  { type: 'income', name: frenchStrings.defaultCategories.income.freelance, emoji: '💻' },
  { type: 'income', name: frenchStrings.defaultCategories.income.reimbursement, emoji: '🔄' },
  { type: 'income', name: frenchStrings.defaultCategories.income.misc, emoji: '🎯' },
];

/** Row name this seed writes into the `seeds` ledger (migration 002). */
export const DEFAULT_CATEGORIES_SEED = 'default_categories';

/**
 * Seed the nine default categories, idempotently (issue #37).
 *
 * The marker lives in the database and is written in the same transaction as
 * the category rows: `BEGIN → 9 inserts → marker → COMMIT`, so any failure
 * rolls back everything — no marker, no partial rows. A call that finds the
 * marker returns immediately without touching the categories, which makes
 * repeated seeding a no-op even after the user renamed, archived or deleted
 * seeded categories: user edits always win and are never overwritten.
 *
 * Every insert goes through the validated repository path (`createCategory`),
 * stamping `created_at`/`updated_at` from the injected `now`; ids come from
 * the injected `generateId` (tests never load `expo-crypto`).
 *
 * Call it right after `openAppDatabase`, once per connection.
 *
 * @returns `true` when this call performed the seed, `false` when the marker
 *   was already present (idempotent no-op).
 * @throws whatever the transaction body throws, after rolling it back.
 */
export async function seedDefaultCategories(
  driver: SqlDriver,
  now: Timestamp,
  generateId: IdGenerator = newId,
): Promise<boolean> {
  const applied = await driver.get<{ name: string }>(
    'SELECT name FROM seeds WHERE name = ?;',
    [DEFAULT_CATEGORIES_SEED],
  );
  if (applied !== undefined) {
    return false;
  }

  await driver.exec('BEGIN');
  try {
    for (const category of SEED_CATEGORIES) {
      await createCategory(driver, category, now, generateId);
    }
    const marker = await driver.run(
      'INSERT INTO seeds (name, applied_at) VALUES (?, ?);',
      [DEFAULT_CATEGORIES_SEED, now],
    );
    if (marker.changes !== 1) {
      throw new Error('seedDefaultCategories: seed marker insert failed');
    }
    await driver.exec('COMMIT');
  } catch (error) {
    await driver.exec('ROLLBACK');
    throw error;
  }
  return true;
}
