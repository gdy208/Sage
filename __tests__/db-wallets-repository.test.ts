import { openMemoryDriver } from '../src/db/drivers/node';
import type { SqlDriver } from '../src/db/driver';
import { initializeDatabase } from '../src/db/migrate';
import { updateWallet } from '../src/db/repositories/wallets';

const CREATED_AT = '2026-11-01T08:00:00.000Z';
const EDITED_AT = '2026-11-30T10:00:00.000Z';

let driver: SqlDriver;

beforeEach(async () => {
  driver = openMemoryDriver();
  await initializeDatabase(driver, { appliedAt: CREATED_AT });
  await driver.run(
    'INSERT INTO wallets (id, name, emoji, opening_amount, opening_date, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?);',
    ['w1', 'Cash', '💰', 5000, '2026-01-01', CREATED_AT, CREATED_AT],
  );
});

afterEach(async () => {
  await driver.close();
});

describe('updateWallet', () => {
  it('stamps updated_at with the injected edit time and leaves created_at alone', async () => {
    await updateWallet(driver, 'w1', { name: 'Portefeuille' }, EDITED_AT);

    const row = await driver.get<{ name: string; created_at: string; updated_at: string }>(
      'SELECT name, created_at, updated_at FROM wallets WHERE id = ?;',
      ['w1'],
    );
    expect(row).toEqual({
      name: 'Portefeuille',
      created_at: CREATED_AT,
      updated_at: EDITED_AT,
    });
  });

  it('stamps updated_at for an emoji-only edit', async () => {
    await updateWallet(driver, 'w1', { emoji: '🏦' }, EDITED_AT);

    const row = await driver.get<{ name: string; emoji: string; updated_at: string }>(
      'SELECT name, emoji, updated_at FROM wallets WHERE id = ?;',
      ['w1'],
    );
    expect(row).toEqual({ name: 'Cash', emoji: '🏦', updated_at: EDITED_AT });
  });

  it('rejects an edit that changes nothing', async () => {
    await expect(updateWallet(driver, 'w1', {}, EDITED_AT)).rejects.toThrow(/nothing to update/);
  });

  it('rejects an edit of a wallet that does not exist', async () => {
    await expect(updateWallet(driver, 'missing', { name: 'x' }, EDITED_AT)).rejects.toThrow(
      /wallet not found/,
    );
  });
});
