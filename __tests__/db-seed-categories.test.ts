import { openMemoryDriver } from '../src/db/drivers/node';
import type { SqlDriver } from '../src/db/driver';
import { initializeDatabase } from '../src/db/migrate';
import { listCategories } from '../src/db/repositories/categories';
import {
  DEFAULT_CATEGORIES_SEED,
  seedDefaultCategories,
} from '../src/db/seedDefaultCategories';
import type { IdGenerator } from '../src/domain/ids';
import { frenchStrings } from '../src/strings/fr';

const SEEDED_AT = '2026-11-30T12:00:00.000Z';
const EDITED_AT = '2026-11-30T15:00:00.000Z';

let driver: SqlDriver;

beforeEach(async () => {
  driver = openMemoryDriver();
  await initializeDatabase(driver, { appliedAt: SEEDED_AT });
});

afterEach(async () => {
  await driver.close();
});

/** Deterministic ids per call, so tests never load the expo-crypto native module. */
function idGenerator(prefix: string): IdGenerator {
  let count = 0;
  return () => `${prefix}-${(count += 1)}`;
}

function markerRows(target: SqlDriver): Promise<{ name: string; applied_at: string }[]> {
  return target.all<{ name: string; applied_at: string }>(
    'SELECT name, applied_at FROM seeds;',
  );
}

describe('seedDefaultCategories', () => {
  it('seeding twice gives exactly one set', async () => {
    const firstSeeded = await seedDefaultCategories(driver, SEEDED_AT, idGenerator('seed-1-'));
    expect(firstSeeded).toBe(true);

    const secondSeeded = await seedDefaultCategories(driver, SEEDED_AT, idGenerator('seed-2-'));
    expect(secondSeeded).toBe(false);

    const categories = await listCategories(driver);
    expect(categories).toHaveLength(9);
    expect(categories.filter((category) => category.type === 'expense')).toHaveLength(5);
    expect(categories.filter((category) => category.type === 'income')).toHaveLength(4);
    expect(new Set(categories.map((category) => category.id)).size).toBe(9);

    const markers = await markerRows(driver);
    expect(markers).toHaveLength(1);
    expect(markers[0]).toEqual({ name: DEFAULT_CATEGORIES_SEED, applied_at: SEEDED_AT });
  });

  it('rolls back every category and the marker when an insert fails', async () => {
    let calls = 0;
    const failingGenerator: IdGenerator = () => {
      calls += 1;
      if (calls === 5) {
        throw new Error('injected id failure');
      }
      return `boom-${calls}`;
    };

    await expect(
      seedDefaultCategories(driver, SEEDED_AT, failingGenerator),
    ).rejects.toThrow('injected id failure');

    expect(await listCategories(driver)).toEqual([]);
    expect(await markerRows(driver)).toEqual([]);

    // The rollback leaves a usable database: a clean call seeds the full set.
    const retried = await seedDefaultCategories(driver, SEEDED_AT, idGenerator('retry-'));
    expect(retried).toBe(true);
    expect(await listCategories(driver)).toHaveLength(9);
    expect(await markerRows(driver)).toHaveLength(1);
  });

  it('takes every name from the French strings file', async () => {
    await seedDefaultCategories(driver, SEEDED_AT, idGenerator('seed-'));

    const categories = await listCategories(driver);
    expect(categories).toHaveLength(9);

    const expenseNames = categories
      .filter((category) => category.type === 'expense')
      .map((category) => category.name)
      .sort();
    expect(expenseNames).toEqual([...Object.values(frenchStrings.defaultCategories.expense)].sort());

    const incomeNames = categories
      .filter((category) => category.type === 'income')
      .map((category) => category.name)
      .sort();
    expect(incomeNames).toEqual([...Object.values(frenchStrings.defaultCategories.income)].sort());

    // `Divers` exists in both kinds (issue #37).
    expect(expenseNames).toContain(frenchStrings.defaultCategories.expense.misc);
    expect(incomeNames).toContain(frenchStrings.defaultCategories.income.misc);
  });

  it('leaves a user rename intact on a repeated run', async () => {
    await seedDefaultCategories(driver, SEEDED_AT, idGenerator('seed-'));

    const renamed = await driver.run(
      'UPDATE categories SET name = ?, updated_at = ? WHERE type = ? AND name = ?;',
      ['Supermarché', EDITED_AT, 'expense', 'Alimentation'],
    );
    expect(renamed.changes).toBe(1);

    const rerun = await seedDefaultCategories(driver, EDITED_AT, idGenerator('rerun-'));
    expect(rerun).toBe(false);

    const categories = await listCategories(driver);
    expect(categories).toHaveLength(9);
    expect(categories.map((category) => category.name)).toContain('Supermarché');
    expect(categories.map((category) => category.name)).not.toContain('Alimentation');

    const edited = await driver.get<{ updated_at: string }>(
      'SELECT updated_at FROM categories WHERE name = ?;',
      ['Supermarché'],
    );
    expect(edited?.updated_at).toBe(EDITED_AT);
  });

  it('keeps an archived category archived on a repeated run', async () => {
    await seedDefaultCategories(driver, SEEDED_AT, idGenerator('seed-'));

    const archived = await driver.run(
      'UPDATE categories SET archived_at = ? WHERE type = ? AND name = ?;',
      [EDITED_AT, 'expense', 'Logement'],
    );
    expect(archived.changes).toBe(1);

    const rerun = await seedDefaultCategories(driver, EDITED_AT, idGenerator('rerun-'));
    expect(rerun).toBe(false);

    const categories = await listCategories(driver);
    expect(categories).toHaveLength(9);
    const logement = categories.find((category) => category.name === 'Logement');
    expect(logement?.archivedAt).toBe(EDITED_AT);
  });

  it('does not recreate a category the user deleted', async () => {
    await seedDefaultCategories(driver, SEEDED_AT, idGenerator('seed-'));

    const deleted = await driver.run('DELETE FROM categories WHERE type = ? AND name = ?;', [
      'income',
      'Freelance',
    ]);
    expect(deleted.changes).toBe(1);

    const rerun = await seedDefaultCategories(driver, EDITED_AT, idGenerator('rerun-'));
    expect(rerun).toBe(false);

    const categories = await listCategories(driver);
    expect(categories).toHaveLength(8);
    expect(categories.map((category) => category.name)).not.toContain('Freelance');
    expect(await markerRows(driver)).toHaveLength(1);
  });
});
