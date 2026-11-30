import { openMemoryDriver } from '../src/db/drivers/node';
import type { SqlDriver } from '../src/db/driver';
import { initializeDatabase } from '../src/db/migrate';
import { listMovements } from '../src/db/repositories/movements';

const CREATED_AT = '2026-11-01T08:00:00.000Z';

let driver: SqlDriver;

/** Seed both wallets used by income, expense and transfer rows. */
async function seedWallets(): Promise<void> {
  await driver.run(
    'INSERT INTO wallets (id, name, emoji, opening_amount, opening_date, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?);',
    ['w1', 'Cash', '💰', 50000, '2026-01-01', CREATED_AT, CREATED_AT],
  );
  await driver.run(
    'INSERT INTO wallets (id, name, emoji, opening_amount, opening_date, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?);',
    ['w2', 'Épargne', '🏦', 0, '2026-01-01', CREATED_AT, CREATED_AT],
  );
}

async function seedCategories(): Promise<void> {
  await driver.run(
    'INSERT INTO categories (id, type, name, emoji, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?);',
    ['c1', 'income', 'Salaire', '💼', CREATED_AT, CREATED_AT],
  );
  await driver.run(
    'INSERT INTO categories (id, type, name, emoji, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?);',
    ['c2', 'expense', 'Alimentation', '🍎', CREATED_AT, CREATED_AT],
  );
}

/** Insert one income or expense movement (wallet + category set). */
async function insertInOut(
  id: string,
  type: 'income' | 'expense',
  amount: number,
  date: string,
  createdAt: string,
  note: string | null,
): Promise<void> {
  await driver.run(
    'INSERT INTO movements (id, type, amount, date, created_at, updated_at, note, wallet_id, category_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);',
    [id, type, amount, date, createdAt, createdAt, note, 'w1', type === 'income' ? 'c1' : 'c2'],
  );
}

/** Insert one transfer movement (source + destination wallets, no category). */
async function insertTransfer(
  id: string,
  amount: number,
  date: string,
  createdAt: string,
): Promise<void> {
  await driver.run(
    'INSERT INTO movements (id, type, amount, date, created_at, updated_at, note, source_wallet_id, destination_wallet_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);',
    [id, 'transfer', amount, date, createdAt, createdAt, null, 'w1', 'w2'],
  );
}

beforeEach(async () => {
  driver = openMemoryDriver();
  await initializeDatabase(driver, { appliedAt: CREATED_AT });
  await seedWallets();
  await seedCategories();
});

afterEach(async () => {
  await driver.close();
});

describe('listMovements', () => {
  it('returns an empty list when no movement is stored', async () => {
    await expect(listMovements(driver)).resolves.toEqual([]);
  });

  it('joins the wallet and category names for income and expense rows', async () => {
    await insertInOut('m1', 'income', 250000, '2026-11-28', '2026-11-28T10:00:00.000Z', 'Prime');
    await insertInOut('m2', 'expense', 1500, '2026-11-28', '2026-11-28T12:00:00.000Z', null);

    const rows = await listMovements(driver);
    expect(rows).toHaveLength(2);

    expect(rows[0]).toEqual({
      id: 'm2',
      type: 'expense',
      amount: 1500,
      date: '2026-11-28',
      createdAt: '2026-11-28T12:00:00.000Z',
      updatedAt: '2026-11-28T12:00:00.000Z',
      note: null,
      walletId: 'w1',
      walletName: 'Cash',
      categoryId: 'c2',
      categoryName: 'Alimentation',
      categoryType: 'expense',
      sourceWalletId: null,
      sourceWalletName: null,
      destinationWalletId: null,
      destinationWalletName: null,
    });
    expect(rows[1]).toMatchObject({
      id: 'm1',
      type: 'income',
      note: 'Prime',
      walletName: 'Cash',
      categoryName: 'Salaire',
      categoryType: 'income',
    });
  });

  it('joins source and destination wallet names for transfers from the data layer', async () => {
    await insertTransfer('t1', 10000, '2026-11-29', '2026-11-29T09:00:00.000Z');

    const rows = await listMovements(driver);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toEqual({
      id: 't1',
      type: 'transfer',
      amount: 10000,
      date: '2026-11-29',
      createdAt: '2026-11-29T09:00:00.000Z',
      updatedAt: '2026-11-29T09:00:00.000Z',
      note: null,
      walletId: null,
      walletName: null,
      categoryId: null,
      categoryName: null,
      categoryType: null,
      sourceWalletId: 'w1',
      sourceWalletName: 'Cash',
      destinationWalletId: 'w2',
      destinationWalletName: 'Épargne',
    });
  });

  it('orders rows date DESC, created_at DESC, id DESC (newest day first)', async () => {
    // Inserted deliberately out of display order.
    await insertInOut('m-old', 'expense', 100, '2026-11-20', '2026-11-20T08:00:00.000Z', null);
    await insertInOut('m-b', 'expense', 200, '2026-11-28', '2026-11-28T10:00:00.000Z', null);
    await insertInOut('m-a', 'income', 300, '2026-11-28', '2026-11-28T10:00:00.000Z', null);
    await insertInOut('m-latest', 'income', 400, '2026-11-28', '2026-11-28T18:00:00.000Z', null);
    await insertTransfer('t1', 500, '2026-11-29', '2026-11-29T09:00:00.000Z');

    const rows = await listMovements(driver);
    // Same createdAt on m-b/m-a breaks on id DESC: 'm-b' > 'm-a'.
    expect(rows.map((row) => row.id)).toEqual(['t1', 'm-latest', 'm-b', 'm-a', 'm-old']);
  });
});
