import { openMemoryDriver } from '../src/db/drivers/node';
import type { SqlDriver } from '../src/db/driver';
import { initializeDatabase } from '../src/db/migrate';
import { listMovements, toDomainMovement } from '../src/db/repositories/movements';
import { listWallets } from '../src/db/repositories/wallets';
import { computeBalance } from '../src/domain/balances';
import { formatFcfa } from '../src/domain/format';
import { computeMonthlySummary, hasMovementsInMonth } from '../src/screens/monthlySummaryLogic';

/**
 * End-to-end proof for issue #15: seeded rows travel through the real
 * repository (`listMovements`) and `toDomainMovement` into
 * `computeMonthlySummary`, exactly as the screen wires them. The seed
 * contains the two exclusion cases of invariants 19 and 20 — a transfer and
 * a wallet carrying an opening amount — so a regression that lets either
 * leak into the totals changes these exact numbers.
 */

const CREATED_AT = '2026-11-01T08:00:00.000Z';
/** Wallet w1 opens with 50 000 FCFA on 2026-01-01 (invariant 20). */
const OPENING_AMOUNT = 50000;

let driver: SqlDriver;

/** Seed both wallets used by income, expense and transfer rows. */
async function seedWallets(): Promise<void> {
  await driver.run(
    'INSERT INTO wallets (id, name, emoji, opening_amount, opening_date, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?);',
    ['w1', 'Cash', '💰', OPENING_AMOUNT, '2026-01-01', CREATED_AT, CREATED_AT],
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
): Promise<void> {
  await driver.run(
    'INSERT INTO movements (id, type, amount, date, created_at, updated_at, wallet_id, category_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?);',
    [id, type, amount, date, CREATED_AT, CREATED_AT, 'w1', type === 'income' ? 'c1' : 'c2'],
  );
}

/** Insert one transfer movement (source + destination wallets, no category). */
async function insertTransfer(id: string, amount: number, date: string): Promise<void> {
  await driver.run(
    'INSERT INTO movements (id, type, amount, date, created_at, updated_at, source_wallet_id, destination_wallet_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?);',
    [id, 'transfer', amount, date, CREATED_AT, CREATED_AT, 'w1', 'w2'],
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

describe('monthly summary over seeded rows', () => {
  it('excludes the transfer and the opening amount from the November totals (invariants 19 and 20)', async () => {
    await insertInOut('m-in', 'income', 10000, '2026-11-05');
    await insertInOut('m-out', 'expense', 3000, '2026-11-12');
    await insertTransfer('t-nov', 7000, '2026-11-20');
    await insertInOut('m-oct', 'income', 99999, '2026-10-15');

    const rows = await listMovements(driver);
    const summary = computeMonthlySummary(rows, '2026-11');

    // income is only the 10 000 income: no 50 000 opening amount (it is not
    // a movement) and no 7 000 transfer (invariant 19).
    expect(summary).toEqual({ income: 10000, expense: 3000, balance: 7000 });
    expect(formatFcfa(summary.income)).toBe('10\u00A0000 F');
    expect(formatFcfa(summary.balance)).toBe('7\u00A0000 F');
  });

  it('applies local calendar month boundaries', async () => {
    await insertInOut('m-in', 'income', 10000, '2026-11-05');
    await insertInOut('m-oct', 'income', 99999, '2026-10-15');

    const rows = await listMovements(driver);
    expect(computeMonthlySummary(rows, '2026-10')).toEqual({
      income: 99999,
      expense: 0,
      balance: 99999,
    });
    expect(computeMonthlySummary(rows, '2026-12')).toEqual({
      income: 0,
      expense: 0,
      balance: 0,
    });
  });

  it('reports a month without movements as empty with zero totals', async () => {
    await insertInOut('m-in', 'income', 10000, '2026-11-05');

    const rows = await listMovements(driver);
    expect(hasMovementsInMonth(rows, '2026-11')).toBe(true);
    expect(hasMovementsInMonth(rows, '2026-12')).toBe(false);
    expect(computeMonthlySummary(rows, '2026-12')).toEqual({
      income: 0,
      expense: 0,
      balance: 0,
    });
  });

  it('keeps the monthly balance distinct from the wallet balance (issue #16)', async () => {
    await insertInOut('m-in', 'income', 10000, '2026-11-05');
    await insertInOut('m-out', 'expense', 3000, '2026-11-12');
    await insertTransfer('t-nov', 7000, '2026-11-20');
    await insertInOut('m-oct', 'income', 99999, '2026-10-15');

    const rows = await listMovements(driver);
    const wallets = await listWallets(driver);

    // Wallet balance (§6): opening 50 000 + 99 999 + 10 000 − 3 000 − 7 000.
    const walletBalance = computeBalance(
      wallets,
      rows.map(toDomainMovement),
      'w1',
      '2026-11-30',
    );
    expect(walletBalance).toBe(149999);

    // Monthly balance: revenus − dépenses of November only (§6), so it must
    // not equal the wallet balance that includes opening amounts, transfers
    // and other months.
    const summary = computeMonthlySummary(rows, '2026-11');
    expect(summary.balance).toBe(7000);
    expect(summary.balance).not.toBe(walletBalance);
  });
});
