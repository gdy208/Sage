import { openMemoryDriver } from '../src/db/drivers/node';
import type { SqlDriver } from '../src/db/driver';
import { initializeDatabase } from '../src/db/migrate';
import { archiveCategory } from '../src/db/repositories/categories';
import {
  deleteMovement,
  listMovements,
  MovementValidationError,
  updateMovement,
} from '../src/db/repositories/movements';
import { archiveWallet, listWallets } from '../src/db/repositories/wallets';
import { computeBalance, computeMonthTotals } from '../src/domain/balances';
import {
  toDomainMovement,
} from '../src/db/repositories/movements';
import type {
  MovementEdit,
  SingleWalletMovementEdit,
  TransferMovementEdit,
} from '../src/domain/movementEdit';
import type { ValidationErrorCode } from '../src/domain/validation';
import { groupMovementsByDay } from '../src/screens/homeLogic';
import { frenchStrings } from '../src/strings/fr';

const CREATED_AT = '2026-11-01T08:00:00.000Z';
const EDITED_AT = '2026-11-30T10:00:00.000Z';
/** Injected device-local reference date: no write or validation reads a clock. */
const TODAY = '2026-11-30';

let driver: SqlDriver;

async function seedWallets(): Promise<void> {
  for (const wallet of [
    ['w1', 'Cash', '💰', '2026-01-01'],
    ['w2', 'Épargne', '🏦', '2026-01-01'],
    ['w-late', 'Investissement', '📈', '2026-06-01'],
    ['w-arch', 'Ancien portefeuille', '📦', '2026-01-01'],
  ]) {
    await driver.run(
      'INSERT INTO wallets (id, name, emoji, opening_amount, opening_date, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?);',
      [wallet[0], wallet[1], wallet[2], 0, wallet[3], CREATED_AT, CREATED_AT],
    );
  }
}

async function seedCategories(): Promise<void> {
  for (const category of [
    ['c1', 'income', 'Salaire', '💼'],
    ['c2', 'expense', 'Alimentation', '🍎'],
    ['c-old', 'income', 'Ancien revenu', '🗂️'],
  ]) {
    await driver.run(
      'INSERT INTO categories (id, type, name, emoji, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?);',
      [category[0], category[1], category[2], category[3], CREATED_AT, CREATED_AT],
    );
  }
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

/**
 * The four-row fixture every scenario starts from:
 * - m1: January income (the row that moves across the month boundary),
 * - m2: January expense, - m3: February income,
 * - m4: January transfer w1 → w2.
 */
async function seedMovements(): Promise<void> {
  await insertInOut('m1', 'income', 100000, '2026-01-31', '2026-01-31T10:00:00.000Z', 'Prime');
  await insertInOut('m2', 'expense', 40000, '2026-01-15', '2026-01-15T10:00:00.000Z', null);
  await insertInOut('m3', 'income', 20000, '2026-02-05', '2026-02-05T10:00:00.000Z', null);
  await insertTransfer('m4', 10000, '2026-01-20', '2026-01-20T10:00:00.000Z');
}

interface StoredRow {
  readonly id: string;
  readonly type: string;
  readonly amount: number;
  readonly date: string;
  readonly note: string | null;
  readonly wallet_id: string | null;
  readonly category_id: string | null;
  readonly source_wallet_id: string | null;
  readonly destination_wallet_id: string | null;
  readonly created_at: string;
  readonly updated_at: string;
}

async function movementRow(id: string): Promise<StoredRow | undefined> {
  return driver.get<StoredRow>(
    `SELECT id, type, amount, date, note, wallet_id, category_id,
            source_wallet_id, destination_wallet_id, created_at, updated_at
     FROM movements WHERE id = ?;`,
    [id],
  );
}

/** Full stamps snapshot of every movement, ordered by id. */
async function stamps(): Promise<readonly StoredRow[]> {
  return driver.all<StoredRow>(
    `SELECT id, type, amount, date, note, wallet_id, category_id,
            source_wallet_id, destination_wallet_id, created_at, updated_at
     FROM movements ORDER BY id;`,
  );
}

/** Domain movements exactly as the screens consume them (list + adapter). */
async function domainMovements() {
  const rows = await listMovements(driver);
  return rows.map(toDomainMovement);
}

async function expectRejected(
  movementId: string,
  edit: MovementEdit,
  code: ValidationErrorCode,
): Promise<void> {
  const caught: unknown = await updateMovement(driver, movementId, edit, TODAY, EDITED_AT).catch(
    (error: unknown) => error,
  );
  expect(caught).toBeInstanceOf(MovementValidationError);
  expect((caught as MovementValidationError).code).toBe(code);
}

function incomeEdit(overrides: Partial<SingleWalletMovementEdit> = {}): SingleWalletMovementEdit {
  return {
    amount: 100000,
    date: '2026-01-31',
    note: 'Prime',
    walletId: 'w1',
    categoryId: 'c1',
    ...overrides,
  };
}

function transferEdit(overrides: Partial<TransferMovementEdit> = {}): TransferMovementEdit {
  return {
    amount: 10000,
    date: '2026-01-20',
    note: '',
    sourceWalletId: 'w1',
    destinationWalletId: 'w2',
    ...overrides,
  };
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

describe('updateMovement', () => {
  it('stamps updated_at with the injected time, never created_at, and touches no other row', async () => {
    await seedMovements();
    const before = await stamps();

    await updateMovement(
      driver,
      'm1',
      incomeEdit({ amount: 150000, date: '2026-01-31', note: 'Prime majorée' }),
      TODAY,
      EDITED_AT,
    );

    const row = await movementRow('m1');
    expect(row).toMatchObject({
      amount: 150000,
      date: '2026-01-31',
      note: 'Prime majorée',
      created_at: '2026-01-31T10:00:00.000Z',
      updated_at: EDITED_AT,
    });
    // Unrelated movements keep every field, ids included.
    const after = await stamps();
    expect(after.filter((movement) => movement.id !== 'm1')).toEqual(
      before.filter((movement) => movement.id !== 'm1'),
    );
    // The joined read model shows the edit immediately.
    const listed = (await listMovements(driver)).find((movement) => movement.id === 'm1');
    expect(listed).toMatchObject({
      amount: 150000,
      note: 'Prime majorée',
      createdAt: '2026-01-31T10:00:00.000Z',
      updatedAt: EDITED_AT,
    });
  });

  it('validates first: a rejected future-date edit leaves the row completely untouched', async () => {
    await seedMovements();
    await expectRejected('m1', incomeEdit({ date: '2026-12-31' }), 'date_in_future');
    expect(await movementRow('m1')).toMatchObject({
      amount: 100000,
      date: '2026-01-31',
      updated_at: '2026-01-31T10:00:00.000Z',
    });
  });

  it('validates first: a rejected non-positive amount never reaches the database', async () => {
    await seedMovements();
    await expectRejected('m1', incomeEdit({ amount: 0 }), 'amount_not_positive');
    expect(await movementRow('m1')).toMatchObject({
      amount: 100000,
      updated_at: '2026-01-31T10:00:00.000Z',
    });
  });

  it('rejects a date before the wallet opening date', async () => {
    await seedMovements();
    await expectRejected('m1', incomeEdit({ date: '2025-12-31' }), 'movement_before_wallet_opening');
    expect(await movementRow('m1')).toMatchObject({
      date: '2026-01-31',
      updated_at: '2026-01-31T10:00:00.000Z',
    });
  });

  it('keeps the stored type when the payload smuggles a type field', async () => {
    await seedMovements();
    const smuggled = { ...incomeEdit({ amount: 123000 }), type: 'expense' } as unknown as MovementEdit;
    await updateMovement(driver, 'm1', smuggled, TODAY, EDITED_AT);

    const row = await movementRow('m1');
    expect(row).toMatchObject({ type: 'income', amount: 123000, updated_at: EDITED_AT });
  });

  it('refuses a transfer-shaped payload for an income movement (type cannot change)', async () => {
    await seedMovements();
    await expect(updateMovement(driver, 'm1', transferEdit(), TODAY, EDITED_AT)).rejects.toThrow(
      /only a transfer edit/,
    );
    expect(await movementRow('m1')).toMatchObject({
      type: 'income',
      amount: 100000,
      updated_at: '2026-01-31T10:00:00.000Z',
    });
  });

  it('refuses an income-shaped payload for a transfer movement (type cannot change)', async () => {
    await seedMovements();
    await expect(updateMovement(driver, 'm4', incomeEdit(), TODAY, EDITED_AT)).rejects.toThrow(
      /requires source and destination/,
    );
    expect(await movementRow('m4')).toMatchObject({
      type: 'transfer',
      amount: 10000,
      updated_at: '2026-01-20T10:00:00.000Z',
    });
  });

  it('KEEPS an archived wallet: editing amount/date/note of its movement succeeds', async () => {
    await seedMovements();
    await archiveWallet(driver, 'w1', CREATED_AT);

    await updateMovement(
      driver,
      'm1',
      incomeEdit({ amount: 777777, date: '2026-01-30', note: 'Après archivage' }),
      TODAY,
      EDITED_AT,
    );
    expect(await movementRow('m1')).toMatchObject({
      amount: 777777,
      date: '2026-01-30',
      note: 'Après archivage',
      wallet_id: 'w1',
      updated_at: EDITED_AT,
    });
  });

  it('KEEPS an archived category: editing the note of its movement succeeds', async () => {
    await seedMovements();
    await archiveCategory(driver, 'c1', CREATED_AT);

    await updateMovement(driver, 'm1', incomeEdit({ note: 'Note après archivage' }), TODAY, EDITED_AT);
    expect(await movementRow('m1')).toMatchObject({
      note: 'Note après archivage',
      category_id: 'c1',
      updated_at: EDITED_AT,
    });
  });

  it('REJECTS changing the wallet reference to an archived wallet', async () => {
    await seedMovements();
    await archiveWallet(driver, 'w-arch', CREATED_AT);

    await expectRejected('m1', incomeEdit({ walletId: 'w-arch' }), 'wallet_archived');
    expect(await movementRow('m1')).toMatchObject({
      wallet_id: 'w1',
      amount: 100000,
      updated_at: '2026-01-31T10:00:00.000Z',
    });
  });

  it('REJECTS changing the category reference to an archived category', async () => {
    await seedMovements();
    await archiveCategory(driver, 'c-old', CREATED_AT);

    await expectRejected('m1', incomeEdit({ categoryId: 'c-old' }), 'category_archived');
    expect(await movementRow('m1')).toMatchObject({
      category_id: 'c1',
      updated_at: '2026-01-31T10:00:00.000Z',
    });
  });

  it('checks BOTH wallets of a transfer: source and destination opening dates', async () => {
    await seedMovements();
    // Destination side: destination opens 2026-06-01, source is fine.
    await expectRejected(
      'm4',
      transferEdit({ sourceWalletId: 'w1', destinationWalletId: 'w-late' }),
      'movement_before_wallet_opening',
    );
    // Source side: source opens 2026-06-01, destination is fine.
    await expectRejected(
      'm4',
      transferEdit({ sourceWalletId: 'w-late', destinationWalletId: 'w2' }),
      'movement_before_wallet_opening',
    );
    expect(await movementRow('m4')).toMatchObject({
      type: 'transfer',
      source_wallet_id: 'w1',
      destination_wallet_id: 'w2',
      updated_at: '2026-01-20T10:00:00.000Z',
    });
  });

  it('REJECTS selecting an archived wallet as the new transfer destination', async () => {
    await seedMovements();
    await archiveWallet(driver, 'w-arch', CREATED_AT);

    await expectRejected(
      'm4',
      transferEdit({ destinationWalletId: 'w-arch' }),
      'wallet_archived',
    );
    expect(await movementRow('m4')).toMatchObject({
      destination_wallet_id: 'w2',
      updated_at: '2026-01-20T10:00:00.000Z',
    });
  });

  it('throws for a movement that does not exist', async () => {
    await expect(
      updateMovement(driver, 'missing', incomeEdit(), TODAY, EDITED_AT),
    ).rejects.toThrow(/movement not found/);
  });

  it('MOVES a movement across a month boundary: January drops, February gains, order follows', async () => {
    await seedMovements();
    const before = await domainMovements();
    expect(computeMonthTotals(before, '2026-01')).toEqual({ income: 100000, expense: 40000, net: 60000 });
    expect(computeMonthTotals(before, '2026-02')).toEqual({ income: 20000, expense: 0, net: 20000 });

    await updateMovement(driver, 'm1', incomeEdit({ date: '2026-02-01' }), TODAY, EDITED_AT);

    const after = await domainMovements();
    expect(computeMonthTotals(after, '2026-01')).toEqual({ income: 0, expense: 40000, net: -40000 });
    expect(computeMonthTotals(after, '2026-02')).toEqual({ income: 120000, expense: 0, net: 120000 });

    // The list and its day grouping follow the moved row: newest day first.
    const rows = await listMovements(driver);
    expect(rows.map((row) => row.id)).toEqual(['m3', 'm1', 'm4', 'm2']);
    const groups = groupMovementsByDay(rows);
    expect(groups.map((group) => group.day)).toEqual([
      '2026-02-05',
      '2026-02-01',
      '2026-01-20',
      '2026-01-15',
    ]);
    expect(groups.some((group) => group.day === '2026-01-31')).toBe(false);
  });

  it('refreshes the derived wallet balance after an amount edit', async () => {
    await seedMovements();
    const before = computeBalance(await listWallets(driver), await domainMovements(), 'w1', '2026-01-31');
    // 100000 income − 40000 expense − 10000 transfer sent.
    expect(before).toBe(50000);

    await updateMovement(driver, 'm1', incomeEdit({ amount: 150000 }), TODAY, EDITED_AT);

    const after = computeBalance(await listWallets(driver), await domainMovements(), 'w1', '2026-01-31');
    expect(after).toBe(100000);
    expect(computeMonthTotals(await domainMovements(), '2026-01')).toEqual({
      income: 150000,
      expense: 40000,
      net: 110000,
    });
  });
});

describe('deleteMovement', () => {
  it('hard-deletes the row: it disappears from the list', async () => {
    await seedMovements();
    await deleteMovement(driver, 'm2');

    const rows = await listMovements(driver);
    expect(rows.map((row) => row.id)).toEqual(['m3', 'm1', 'm4']);
    expect(await movementRow('m2')).toBeUndefined();
  });

  it('leaves every unrelated movement untouched (ids, stamps, amounts)', async () => {
    await seedMovements();
    const before = await stamps();
    await deleteMovement(driver, 'm1');

    const after = await stamps();
    expect(after.map((row) => row.id)).toEqual(['m2', 'm3', 'm4']);
    expect(after).toEqual(before.filter((row) => row.id !== 'm1'));
  });

  it('drops the movement from the month totals without side effects', async () => {
    await seedMovements();
    await deleteMovement(driver, 'm1');

    const movements = await domainMovements();
    expect(computeMonthTotals(movements, '2026-01')).toEqual({ income: 0, expense: 40000, net: -40000 });
    expect(computeMonthTotals(movements, '2026-02')).toEqual({ income: 20000, expense: 0, net: 20000 });
  });

  it('throws when the movement does not exist, and refuses a second delete', async () => {
    await expect(deleteMovement(driver, 'missing')).rejects.toThrow(/movement not found/);
    await seedMovements();
    await deleteMovement(driver, 'm1');
    await expect(deleteMovement(driver, 'm1')).rejects.toThrow(/movement not found/);
  });

  it('asks for an explicit French confirmation that promises no undo', () => {
    expect(frenchStrings.edit.deleteAction).toBe('Supprimer');
    expect(frenchStrings.edit.deleteTitle).toContain('Supprimer');
    expect(frenchStrings.edit.deleteMessage.toLowerCase()).toContain('annul');
    expect(frenchStrings.edit.deleteMessage.toLowerCase()).toContain('définitiv');
  });
});
