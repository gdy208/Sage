import { openMemoryDriver } from '../src/db/drivers/node';
import type { SqlDriver } from '../src/db/driver';
import { initializeDatabase } from '../src/db/migrate';
import {
  archiveWallet,
  createWallet,
  deleteWallet,
  listWallets,
  restoreWallet,
  WalletInUseError,
} from '../src/db/repositories/wallets';
import { buildWalletSheetInput } from '../src/screens/manageLogic';

const CREATED_AT = '2026-11-01T08:00:00.000Z';
const ARCHIVED_AT = '2026-11-20T09:30:00.000Z';
const RESTORED_AT = '2026-11-25T14:00:00.000Z';
const TODAY = '2026-11-30';
const OPENING_DATE = '2026-11-05';
const MOVEMENT_DATE = '2026-11-10';

let driver: SqlDriver;

/** Insert a wallet row directly, so each test controls its archive state. */
async function seedWallet(id: string): Promise<void> {
  await driver.run(
    'INSERT INTO wallets (id, name, emoji, opening_amount, opening_date, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?);',
    [id, `Wallet ${id}`, '💰', 5000, OPENING_DATE, CREATED_AT, CREATED_AT],
  );
}

/** Insert the income category every income/expense movement must reference. */
async function seedCategory(): Promise<void> {
  await driver.run(
    'INSERT INTO categories (id, type, name, emoji, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?);',
    ['c1', 'income', 'Salaire', '💼', CREATED_AT, CREATED_AT],
  );
}

async function insertIncome(walletId: string, movementId = 'm1'): Promise<void> {
  await driver.run(
    'INSERT INTO movements (id, type, amount, date, created_at, updated_at, wallet_id, category_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?);',
    [movementId, 'income', 1000, MOVEMENT_DATE, CREATED_AT, CREATED_AT, walletId, 'c1'],
  );
}

async function insertTransfer(
  sourceWalletId: string,
  destinationWalletId: string,
  movementId = 't1',
): Promise<void> {
  await driver.run(
    'INSERT INTO movements (id, type, amount, date, created_at, updated_at, source_wallet_id, destination_wallet_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?);',
    [movementId, 'transfer', 700, MOVEMENT_DATE, CREATED_AT, CREATED_AT, sourceWalletId, destinationWalletId],
  );
}

async function walletRow(id: string): Promise<{
  archived_at: string | null;
  created_at: string;
  updated_at: string;
} | undefined> {
  return driver.get('SELECT archived_at, created_at, updated_at FROM wallets WHERE id = ?;', [id]);
}

beforeEach(async () => {
  driver = openMemoryDriver();
  await initializeDatabase(driver, { appliedAt: CREATED_AT });
  await seedCategory();
  await seedWallet('w1');
  await seedWallet('w2');
});

afterEach(async () => {
  await driver.close();
});

describe('archiveWallet', () => {
  it('stamps archived_at and updated_at from the injected now, leaving created_at alone', async () => {
    await archiveWallet(driver, 'w1', ARCHIVED_AT);

    await expect(walletRow('w1')).resolves.toMatchObject({
      archived_at: ARCHIVED_AT,
      created_at: CREATED_AT,
      updated_at: ARCHIVED_AT,
    });
    await expect(listWallets(driver)).resolves.toMatchObject([
      { id: 'w1', archivedAt: ARCHIVED_AT },
      { id: 'w2', archivedAt: null },
    ]);
  });

  it('rejects a wallet that does not exist', async () => {
    await expect(archiveWallet(driver, 'missing', ARCHIVED_AT)).rejects.toThrow(
      /wallet not found/,
    );
  });

  it('rejects a wallet that is already archived', async () => {
    await archiveWallet(driver, 'w1', ARCHIVED_AT);
    await expect(archiveWallet(driver, 'w1', RESTORED_AT)).rejects.toThrow(/already archived/);
    // The refused second call must not restamp the row.
    await expect(walletRow('w1')).resolves.toMatchObject({ updated_at: ARCHIVED_AT });
  });
});

describe('restoreWallet', () => {
  it('clears archived_at and stamps updated_at from the injected now', async () => {
    await archiveWallet(driver, 'w1', ARCHIVED_AT);

    await restoreWallet(driver, 'w1', RESTORED_AT);

    await expect(walletRow('w1')).resolves.toMatchObject({
      archived_at: null,
      created_at: CREATED_AT,
      updated_at: RESTORED_AT,
    });
    await expect(listWallets(driver)).resolves.toMatchObject([
      { id: 'w1', archivedAt: null },
      { id: 'w2', archivedAt: null },
    ]);
  });

  it('rejects an active wallet', async () => {
    await expect(restoreWallet(driver, 'w1', RESTORED_AT)).rejects.toThrow(/already active/);
  });

  it('rejects a wallet that does not exist', async () => {
    await expect(restoreWallet(driver, 'missing', RESTORED_AT)).rejects.toThrow(/wallet not found/);
  });

  it('makes an archived wallet round-trip back to its active state', async () => {
    await archiveWallet(driver, 'w1', ARCHIVED_AT);
    await restoreWallet(driver, 'w1', RESTORED_AT);

    const wallets = await listWallets(driver);
    const wallet = wallets.find((candidate) => candidate.id === 'w1');
    expect(wallet?.archivedAt).toBeNull();
  });
});

describe('deleteWallet', () => {
  it('removes an unused active wallet', async () => {
    await deleteWallet(driver, 'w1');

    const ids = (await listWallets(driver)).map((wallet) => wallet.id);
    expect(ids).not.toContain('w1');
    expect(ids).toContain('w2');
  });

  it('removes an archived wallet that no movement references', async () => {
    await archiveWallet(driver, 'w1', ARCHIVED_AT);

    await deleteWallet(driver, 'w1');

    await expect(walletRow('w1')).resolves.toBeUndefined();
  });

  it('refuses with WalletInUseError when an income movement references the wallet, keeping the row', async () => {
    await insertIncome('w1');

    await expect(deleteWallet(driver, 'w1')).rejects.toThrow(WalletInUseError);
    await expect(deleteWallet(driver, 'w1')).rejects.toMatchObject({
      name: 'WalletInUseError',
      message: expect.stringContaining('w1'),
    });
    await expect(walletRow('w1')).resolves.toBeDefined();
    // §4.12: the used wallet is still there to be archived instead.
    await archiveWallet(driver, 'w1', ARCHIVED_AT);
    await expect(walletRow('w1')).resolves.toMatchObject({ archived_at: ARCHIVED_AT });
  });

  it('refuses with WalletInUseError when a transfer names the wallet as its source', async () => {
    await insertTransfer('w1', 'w2');

    await expect(deleteWallet(driver, 'w1')).rejects.toThrow(WalletInUseError);
    await expect(walletRow('w1')).resolves.toBeDefined();
    // Both sides of the transfer are referenced, so neither can be deleted…
    await expect(deleteWallet(driver, 'w2')).rejects.toThrow(WalletInUseError);
    // …and both remain archivable.
    await archiveWallet(driver, 'w1', ARCHIVED_AT);
    await expect(walletRow('w1')).resolves.toMatchObject({ archived_at: ARCHIVED_AT });
  });

  it('refuses with WalletInUseError when a transfer names the wallet as its destination', async () => {
    await insertTransfer('w2', 'w1');

    await expect(deleteWallet(driver, 'w1')).rejects.toThrow(WalletInUseError);
    await expect(walletRow('w1')).resolves.toBeDefined();
  });

  it('rejects a wallet that does not exist', async () => {
    await expect(deleteWallet(driver, 'missing')).rejects.toThrow(/wallet not found/);
  });
});

describe('immediate visibility after creation', () => {
  it('returns a wallet created from a sheet draft on the very next listWallets call', async () => {
    const input = buildWalletSheetInput(
      {
        name: '  Orange Money  ',
        emoji: '📱',
        amountText: '10 000',
        openingDateText: TODAY,
      },
      TODAY,
    );
    expect(input).toEqual({
      name: 'Orange Money',
      emoji: '📱',
      openingAmount: 10000,
      openingDate: TODAY,
    });
    if (input === undefined) {
      throw new Error('expected the sheet draft to build a wallet input');
    }

    await createWallet(driver, input, CREATED_AT, () => 'sheet-wallet');

    const wallets = await listWallets(driver);
    const created = wallets.find((wallet) => wallet.id === 'sheet-wallet');
    expect(created).toBeDefined();
    expect(created).toMatchObject({ name: 'Orange Money', emoji: '📱', archivedAt: null });
    // Immediately selectable: active, hence not archived.
    expect(created?.archivedAt).toBeNull();
  });
});
