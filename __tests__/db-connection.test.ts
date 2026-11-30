import { openConnection } from '../src/db/connection';
import { openMemoryDriver } from '../src/db/drivers/node';
import type { SqlDriver } from '../src/db/driver';
import { initializeDatabase, runMigrations } from '../src/db/migrate';

const APPLIED_AT = '2026-11-30T10:00:00.000Z';

let driver: SqlDriver;

beforeEach(() => {
  driver = openMemoryDriver();
});

afterEach(async () => {
  await driver.close();
});

/** One wallet, one expense category and one expense movement referencing both. */
async function seedWalletWithMovement(target: SqlDriver): Promise<void> {
  await target.run(
    'INSERT INTO wallets (id, name, emoji, opening_amount, opening_date, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?);',
    ['w1', 'Cash', '💰', 5000, '2026-01-01', APPLIED_AT, APPLIED_AT],
  );
  await target.run(
    'INSERT INTO categories (id, type, name, emoji, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?);',
    ['c1', 'expense', 'Alimentation', '🛒', APPLIED_AT, APPLIED_AT],
  );
  await target.run(
    'INSERT INTO movements (id, type, amount, date, created_at, updated_at, wallet_id, category_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?);',
    ['m1', 'expense', 500, '2026-01-05', APPLIED_AT, APPLIED_AT, 'w1', 'c1'],
  );
}

describe('openConnection', () => {
  it('turns foreign key enforcement on for this connection', async () => {
    await openConnection(driver);
    const row = await driver.get<{ foreign_keys: number }>('PRAGMA foreign_keys;');
    expect(row?.foreign_keys).toBe(1);
  });

  it('makes ON DELETE RESTRICT block deleting a wallet that has movements', async () => {
    await initializeDatabase(driver, { appliedAt: APPLIED_AT });
    await seedWalletWithMovement(driver);

    await expect(driver.exec("DELETE FROM wallets WHERE id = 'w1';")).rejects.toThrow(
      /FOREIGN KEY/i,
    );

    const wallets = await driver.all<{ id: string }>('SELECT id FROM wallets;');
    expect(wallets.map((wallet) => wallet.id)).toEqual(['w1']);
    const movements = await driver.all<{ id: string }>('SELECT id FROM movements;');
    expect(movements).toHaveLength(1);
  });

  it('is load-bearing: with enforcement off the same delete orphans its movements', async () => {
    await initializeDatabase(driver, { appliedAt: APPLIED_AT });
    await seedWalletWithMovement(driver);

    await driver.exec('PRAGMA foreign_keys = OFF;');
    await driver.exec("DELETE FROM wallets WHERE id = 'w1';");

    const wallets = await driver.all<{ id: string }>('SELECT id FROM wallets;');
    expect(wallets).toEqual([]);
    const movements = await driver.all<{ id: string; wallet_id: string }>(
      'SELECT id, wallet_id FROM movements;',
    );
    expect(movements).toEqual([{ id: 'm1', wallet_id: 'w1' }]);
  });
});
