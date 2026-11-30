import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { openMemoryDriver } from '../src/db/drivers/node';
import type { SqlDriver } from '../src/db/driver';
import { initializeDatabase } from '../src/db/migrate';
import * as categoriesRepository from '../src/db/repositories/categories';
import {
  archiveCategory,
  CategoryInUseError,
  createCategory,
  deleteCategory,
  listCategories,
  renameCategory,
  restoreCategory,
  setCategoryEmoji,
} from '../src/db/repositories/categories';
import { buildCategorySheetInput } from '../src/screens/manageLogic';

const CREATED_AT = '2026-11-01T08:00:00.000Z';
const ARCHIVED_AT = '2026-11-20T09:30:00.000Z';
const EDITED_AT = '2026-11-25T14:00:00.000Z';
const MOVEMENT_DATE = '2026-11-10';

let driver: SqlDriver;

async function seedCategory(id: string, type = 'income'): Promise<void> {
  await driver.run(
    'INSERT INTO categories (id, type, name, emoji, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?);',
    [id, type, `Category ${id}`, '💼', CREATED_AT, CREATED_AT],
  );
}

async function seedWallet(id: string): Promise<void> {
  await driver.run(
    'INSERT INTO wallets (id, name, emoji, opening_amount, opening_date, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?);',
    [id, `Wallet ${id}`, '💰', 5000, '2026-11-05', CREATED_AT, CREATED_AT],
  );
}

/** One income movement referencing `categoryId`, so the category counts as used. */
async function insertIncomeMovement(categoryId: string, movementId = 'm1'): Promise<void> {
  await driver.run(
    'INSERT INTO movements (id, type, amount, date, created_at, updated_at, wallet_id, category_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?);',
    [movementId, 'income', 1000, MOVEMENT_DATE, CREATED_AT, CREATED_AT, 'w1', categoryId],
  );
}

async function categoryRow(id: string): Promise<{
  type: string;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
} | undefined> {
  return driver.get('SELECT type, archived_at, created_at, updated_at FROM categories WHERE id = ?;', [
    id,
  ]);
}

beforeEach(async () => {
  driver = openMemoryDriver();
  await initializeDatabase(driver, { appliedAt: CREATED_AT });
  await seedWallet('w1');
  await seedCategory('c1');
  await seedCategory('c2', 'expense');
});

afterEach(async () => {
  await driver.close();
});

describe('createCategory round-trip', () => {
  it('returns a category created from a sheet draft on the very next listCategories call', async () => {
    const input = buildCategorySheetInput({ type: 'expense', name: '  Alimentation ', emoji: '🍞' });
    expect(input).toEqual({ type: 'expense', name: 'Alimentation', emoji: '🍞' });
    if (input === undefined) {
      throw new Error('expected the sheet draft to build a category input');
    }

    const id = await createCategory(driver, input, CREATED_AT, () => 'sheet-category');

    const categories = await listCategories(driver);
    const created = categories.find((category) => category.id === id);
    expect(created).toBeDefined();
    // Selectable immediately: active (archivedAt null) and already typed.
    expect(created).toMatchObject({
      type: 'expense',
      name: 'Alimentation',
      emoji: '🍞',
      archivedAt: null,
    });
  });
});

describe('archiveCategory', () => {
  it('stamps archived_at and updated_at from the injected now, leaving created_at alone', async () => {
    await archiveCategory(driver, 'c1', ARCHIVED_AT);

    const row = await categoryRow('c1');
    expect(row).toEqual({
      type: 'income',
      archived_at: ARCHIVED_AT,
      created_at: CREATED_AT,
      updated_at: ARCHIVED_AT,
    });
    await expect(listCategories(driver)).resolves.toMatchObject([
      { id: 'c1', archivedAt: ARCHIVED_AT },
      { id: 'c2', archivedAt: null },
    ]);
  });

  it('rejects a category that does not exist', async () => {
    await expect(archiveCategory(driver, 'missing', ARCHIVED_AT)).rejects.toThrow(
      /category not found/,
    );
  });

  it('rejects a category that is already archived', async () => {
    await archiveCategory(driver, 'c1', ARCHIVED_AT);
    await expect(archiveCategory(driver, 'c1', EDITED_AT)).rejects.toThrow(/already archived/);
    await expect(categoryRow('c1')).resolves.toMatchObject({ updated_at: ARCHIVED_AT });
  });
});

describe('restoreCategory', () => {
  it('clears archived_at and stamps updated_at from the injected now', async () => {
    await archiveCategory(driver, 'c1', ARCHIVED_AT);

    await restoreCategory(driver, 'c1', EDITED_AT);

    const row = await categoryRow('c1');
    expect(row).toEqual({
      type: 'income',
      archived_at: null,
      created_at: CREATED_AT,
      updated_at: EDITED_AT,
    });
  });

  it('rejects an active category', async () => {
    await expect(restoreCategory(driver, 'c1', EDITED_AT)).rejects.toThrow(/already active/);
  });

  it('rejects a category that does not exist', async () => {
    await expect(restoreCategory(driver, 'missing', EDITED_AT)).rejects.toThrow(
      /category not found/,
    );
  });
});

describe('deleteCategory', () => {
  it('removes an unused category', async () => {
    await deleteCategory(driver, 'c2');

    const ids = (await listCategories(driver)).map((category) => category.id);
    expect(ids).not.toContain('c2');
    expect(ids).toContain('c1');
  });

  it('removes an archived category that no movement references', async () => {
    await archiveCategory(driver, 'c1', ARCHIVED_AT);

    await deleteCategory(driver, 'c1');

    await expect(categoryRow('c1')).resolves.toBeUndefined();
  });

  it('refuses with CategoryInUseError when a movement references the category, keeping the row', async () => {
    await insertIncomeMovement('c1');

    await expect(deleteCategory(driver, 'c1')).rejects.toThrow(CategoryInUseError);
    await expect(deleteCategory(driver, 'c1')).rejects.toMatchObject({
      name: 'CategoryInUseError',
      message: expect.stringContaining('c1'),
    });
    await expect(categoryRow('c1')).resolves.toBeDefined();
    // §4.12: the used category is still there to be archived instead.
    await archiveCategory(driver, 'c1', ARCHIVED_AT);
    await expect(categoryRow('c1')).resolves.toMatchObject({ archived_at: ARCHIVED_AT });
  });

  it('rejects a category that does not exist', async () => {
    await expect(deleteCategory(driver, 'missing')).rejects.toThrow(/category not found/);
  });
});

describe('renameCategory', () => {
  it('renames, preserves id and type, and stamps updated_at from the injected now', async () => {
    await renameCategory(driver, 'c1', 'Salaire mensuel', EDITED_AT);

    const row = await categoryRow('c1');
    expect(row).toEqual({
      type: 'income',
      archived_at: null,
      created_at: CREATED_AT,
      updated_at: EDITED_AT,
    });
    const renamed = (await listCategories(driver)).find((category) => category.id === 'c1');
    expect(renamed?.name).toBe('Salaire mensuel');
  });

  it('rejects a blank name and an unknown category', async () => {
    await expect(renameCategory(driver, 'c1', '   ', EDITED_AT)).rejects.toThrow(
      /name must not be empty/,
    );
    await expect(renameCategory(driver, 'missing', 'x', EDITED_AT)).rejects.toThrow(
      /category not found/,
    );
    // A refused rename leaves the row untouched.
    await expect(categoryRow('c1')).resolves.toMatchObject({ updated_at: CREATED_AT });
  });

  it('renames a used category without changing its immutable type', async () => {
    await insertIncomeMovement('c1');

    await renameCategory(driver, 'c1', 'Salaire', EDITED_AT);

    const row = await categoryRow('c1');
    expect(row).toMatchObject({ type: 'income', updated_at: EDITED_AT });
    // The movement still points at the same id and kind.
    const movement = await driver.get<{ category_id: string }>(
      'SELECT category_id FROM movements WHERE id = ?;',
      ['m1'],
    );
    expect(movement?.category_id).toBe('c1');
  });
});

describe('setCategoryEmoji', () => {
  it('changes the emoji, preserves id and type, and stamps updated_at', async () => {
    await setCategoryEmoji(driver, 'c2', '🛒', EDITED_AT);

    const row = await categoryRow('c2');
    expect(row).toEqual({
      type: 'expense',
      archived_at: null,
      created_at: CREATED_AT,
      updated_at: EDITED_AT,
    });
    const updated = (await listCategories(driver)).find((category) => category.id === 'c2');
    expect(updated?.emoji).toBe('🛒');
  });

  it('rejects a blank emoji and an unknown category', async () => {
    await expect(setCategoryEmoji(driver, 'c1', ' ', EDITED_AT)).rejects.toThrow(
      /emoji must not be empty/,
    );
    await expect(setCategoryEmoji(driver, 'missing', '🛒', EDITED_AT)).rejects.toThrow(
      /category not found/,
    );
    await expect(categoryRow('c1')).resolves.toMatchObject({ updated_at: CREATED_AT });
  });

  it('changes the emoji of a used category without changing its type', async () => {
    await insertIncomeMovement('c1');

    await setCategoryEmoji(driver, 'c1', '🏦', EDITED_AT);

    await expect(categoryRow('c1')).resolves.toMatchObject({ type: 'income' });
  });
});

describe('category type immutability (§4.13)', () => {
  it('exports no operation capable of changing a category type', () => {
    // Allowlist: any new export must be reviewed before it can join this file;
    // there is deliberately no setCategoryType / updateCategoryType path.
    expect(Object.keys(categoriesRepository).sort()).toEqual([
      'CategoryInUseError',
      'archiveCategory',
      'createCategory',
      'deleteCategory',
      'listCategories',
      'renameCategory',
      'restoreCategory',
      'setCategoryEmoji',
    ]);
  });

  it('writes the type column nowhere in the repository source', () => {
    const source = readFileSync(
      join(__dirname, '..', 'src', 'db', 'repositories', 'categories.ts'),
      'utf8',
    );
    expect(source).not.toMatch(/SET\s+type\s*=/i);
    expect(source).not.toMatch(/SET\s*\n?\s*type\s*=/i);
  });
});
