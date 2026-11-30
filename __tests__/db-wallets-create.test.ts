import { openMemoryDriver } from '../src/db/drivers/node';
import type { SqlDriver } from '../src/db/driver';
import { initializeDatabase } from '../src/db/migrate';
import { createWallet, listWallets } from '../src/db/repositories/wallets';
import type { IdGenerator } from '../src/domain/ids';

const CREATED_AT = '2026-11-05T09:30:00.000Z';
const SECOND_AT = '2026-11-05T09:31:00.000Z';
const OPENING_DATE = '2026-11-05';

let driver: SqlDriver;

/** Deterministic generator: tests never load the expo-crypto native module. */
function generatorOf(id: string): IdGenerator {
  return () => id;
}

const BASE_WALLET = {
  name: 'Portefeuille principal',
  emoji: '💰',
  openingAmount: 25000,
  openingDate: OPENING_DATE,
} as const;

beforeEach(async () => {
  driver = openMemoryDriver();
  await initializeDatabase(driver, { appliedAt: CREATED_AT });
});

afterEach(async () => {
  await driver.close();
});

describe('createWallet', () => {
  it('persists a wallet and returns the id produced by the injected generator', async () => {
    const generateId = jest.fn(() => 'wallet-42');

    const id = await createWallet(driver, BASE_WALLET, CREATED_AT, generateId);

    expect(id).toBe('wallet-42');
    expect(generateId).toHaveBeenCalledTimes(1);
    await expect(listWallets(driver)).resolves.toEqual([
      {
        id: 'wallet-42',
        name: 'Portefeuille principal',
        emoji: '💰',
        openingAmount: 25000,
        openingDate: OPENING_DATE,
        archivedAt: null,
      },
    ]);
  });

  it('stamps created_at and updated_at from the injected now, never from the clock', async () => {
    await createWallet(driver, BASE_WALLET, CREATED_AT, generatorOf('w1'));
    await createWallet(
      driver,
      { ...BASE_WALLET, name: 'Épargne' },
      SECOND_AT,
      generatorOf('w2'),
    );

    const rows = await driver.all<{ id: string; created_at: string; updated_at: string }>(
      'SELECT id, created_at, updated_at FROM wallets ORDER BY rowid;',
    );

    expect(rows).toEqual([
      { id: 'w1', created_at: CREATED_AT, updated_at: CREATED_AT },
      { id: 'w2', created_at: SECOND_AT, updated_at: SECOND_AT },
    ]);
  });

  it('rejects a negative opening amount before writing anything', async () => {
    await expect(
      createWallet(driver, { ...BASE_WALLET, openingAmount: -100 }, CREATED_AT, generatorOf('w1')),
    ).rejects.toMatchObject({ code: 'amount_negative' });

    await expect(listWallets(driver)).resolves.toEqual([]);
  });

  it('rejects a fractional opening amount (integer FCFA only)', async () => {
    await expect(
      createWallet(driver, { ...BASE_WALLET, openingAmount: 12.5 }, CREATED_AT, generatorOf('w1')),
    ).rejects.toMatchObject({ name: 'WalletValidationError', code: 'amount_not_integer' });

    await expect(listWallets(driver)).resolves.toEqual([]);
  });

  it('rejects an opening amount beyond the safe integer range', async () => {
    await expect(
      createWallet(
        driver,
        { ...BASE_WALLET, openingAmount: Number.MAX_SAFE_INTEGER + 2 },
        CREATED_AT,
        generatorOf('w1'),
      ),
    ).rejects.toMatchObject({ code: 'amount_unsafe_integer' });
  });

  it('accepts a zero opening amount', async () => {
    const id = await createWallet(
      driver,
      { ...BASE_WALLET, openingAmount: 0 },
      CREATED_AT,
      generatorOf('w-zero'),
    );

    expect(id).toBe('w-zero');
    await expect(listWallets(driver)).resolves.toMatchObject([{ openingAmount: 0 }]);
  });

  it('rejects an impossible opening date', async () => {
    await expect(
      createWallet(
        driver,
        { ...BASE_WALLET, openingDate: '2026-02-30' },
        CREATED_AT,
        generatorOf('w1'),
      ),
    ).rejects.toMatchObject({ code: 'date_invalid' });

    await expect(
      createWallet(driver, { ...BASE_WALLET, openingDate: '05/11/2026' }, CREATED_AT, generatorOf('w1')),
    ).rejects.toMatchObject({ code: 'date_invalid' });

    await expect(listWallets(driver)).resolves.toEqual([]);
  });

  it('rejects an empty name or an empty emoji', async () => {
    await expect(
      createWallet(driver, { ...BASE_WALLET, name: '   ' }, CREATED_AT, generatorOf('w1')),
    ).rejects.toThrow(/name must not be empty/);

    await expect(
      createWallet(driver, { ...BASE_WALLET, emoji: '' }, CREATED_AT, generatorOf('w1')),
    ).rejects.toThrow(/emoji must not be empty/);

    await expect(listWallets(driver)).resolves.toEqual([]);
  });
});

describe('listWallets', () => {
  it('returns an empty list before any wallet exists', async () => {
    await expect(listWallets(driver)).resolves.toEqual([]);
  });

  it('round-trips several wallets sharing one emoji, in insertion order', async () => {
    await createWallet(driver, BASE_WALLET, CREATED_AT, generatorOf('w1'));
    await createWallet(
      driver,
      { ...BASE_WALLET, name: 'Courses', emoji: '💰', openingAmount: 0 },
      CREATED_AT,
      generatorOf('w2'),
    );
    await createWallet(
      driver,
      { ...BASE_WALLET, name: 'Voyage', emoji: '💰', openingAmount: 150000, openingDate: '2026-12-01' },
      SECOND_AT,
      generatorOf('w3'),
    );

    const wallets = await listWallets(driver);

    expect(wallets.map((wallet) => wallet.id)).toEqual(['w1', 'w2', 'w3']);
    expect(wallets.map((wallet) => wallet.emoji)).toEqual(['💰', '💰', '💰']);
    expect(wallets.map((wallet) => wallet.openingAmount)).toEqual([25000, 0, 150000]);
    expect(wallets.every((wallet) => wallet.archivedAt === null)).toBe(true);
  });

  it('is empty again after the connection is closed and reopened', async () => {
    await createWallet(driver, BASE_WALLET, CREATED_AT, generatorOf('w1'));
    await driver.close();

    driver = openMemoryDriver();
    await initializeDatabase(driver, { appliedAt: CREATED_AT });
    await expect(listWallets(driver)).resolves.toEqual([]);
  });
});
