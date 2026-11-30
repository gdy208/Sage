import { openMemoryDriver } from '../src/db/drivers/node';
import type { SqlDriver, SqlValue } from '../src/db/driver';
import { initializeDatabase, runMigrations } from '../src/db/migrate';

const APPLIED_AT = '2026-11-30T10:00:00.000Z';

let driver: SqlDriver;

beforeEach(() => {
  driver = openMemoryDriver();
});

afterEach(async () => {
  await driver.close();
});

async function init(): Promise<void> {
  await initializeDatabase(driver, { appliedAt: APPLIED_AT });
}

async function insertWallet(target: SqlDriver, id = 'w1'): Promise<void> {
  await target.run(
    'INSERT INTO wallets (id, name, emoji, opening_amount, opening_date, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?);',
    [id, `Wallet ${id}`, '💰', 1000, '2026-01-01', APPLIED_AT, APPLIED_AT],
  );
}

async function insertCategory(target: SqlDriver, id = 'c1'): Promise<void> {
  await target.run(
    'INSERT INTO categories (id, type, name, emoji, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?);',
    [id, 'expense', `Category ${id}`, '🏷️', APPLIED_AT, APPLIED_AT],
  );
}

interface MovementRow {
  id?: string;
  type: string;
  amount?: SqlValue;
  note?: string | null;
  walletId?: string | null;
  categoryId?: string | null;
  sourceWalletId?: string | null;
  destinationWalletId?: string | null;
}

async function insertMovement(target: SqlDriver, row: MovementRow): Promise<void> {
  await target.run(
    `INSERT INTO movements (id, type, amount, date, created_at, updated_at, note, wallet_id, category_id, source_wallet_id, destination_wallet_id)
     VALUES (?, ?, ?, '2026-01-05', ?, ?, ?, ?, ?, ?, ?);`,
    [
      row.id ?? 'm1',
      row.type,
      row.amount ?? 100,
      APPLIED_AT,
      APPLIED_AT,
      row.note ?? null,
      row.walletId ?? null,
      row.categoryId ?? null,
      row.sourceWalletId ?? null,
      row.destinationWalletId ?? null,
    ],
  );
}

async function tableColumns(target: SqlDriver, table: string): Promise<string[]> {
  const rows = await target.all<{ name: string }>(`PRAGMA table_info(${table});`);
  return rows.map((row) => row.name);
}

describe('initialization', () => {
  it('applies migrations 001 and 002 once and records them in the schema ledger', async () => {
    const applied = await initializeDatabase(driver, { appliedAt: APPLIED_AT });
    expect(applied).toEqual([1, 2]);

    const ledger = await driver.all<{ version: number; name: string; applied_at: string }>(
      'SELECT version, name, applied_at FROM schema_migrations;',
    );
    expect(ledger).toEqual([
      { version: 1, name: 'init', applied_at: APPLIED_AT },
      { version: 2, name: 'seeds_ledger', applied_at: APPLIED_AT },
    ]);
  });

  it('is repeatable: a second run applies nothing and does not fail', async () => {
    await init();
    const appliedAgain = await initializeDatabase(driver, {
      appliedAt: '2026-12-01T00:00:00.000Z',
    });
    expect(appliedAgain).toEqual([]);

    const ledger = await driver.all('SELECT version FROM schema_migrations;');
    expect(ledger).toHaveLength(2);
  });

  it('rolls a failed migration back and records nothing in the ledger', async () => {
    await expect(
      runMigrations(driver, {
        appliedAt: APPLIED_AT,
        migrations: [
          {
            version: 99,
            name: 'broken',
            sql: 'CREATE TABLE partial_probe (x INTEGER);\nINSERT INTO table_that_does_not_exist VALUES (1);',
          },
        ],
      }),
    ).rejects.toThrow();

    const probe = await driver.all<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE name = 'partial_probe';",
    );
    expect(probe).toEqual([]);
    const ledger = await driver.all('SELECT version FROM schema_migrations;');
    expect(ledger).toEqual([]);
  });

  it('rejects duplicate migration versions before applying anything', async () => {
    const duplicate = [
      { version: 1, name: 'a', sql: 'SELECT 1;' },
      { version: 1, name: 'b', sql: 'SELECT 1;' },
    ];
    await expect(
      runMigrations(driver, { appliedAt: APPLIED_AT, migrations: duplicate }),
    ).rejects.toThrow(/duplicate migration version/);
  });
});

describe('schema shape', () => {
  beforeEach(async () => {
    await init();
  });

  it('keeps wallet opening facts, archived_at, and no stored balance', async () => {
    const columns = await tableColumns(driver, 'wallets');
    expect(columns).toEqual(
      expect.arrayContaining([
        'id',
        'name',
        'emoji',
        'opening_amount',
        'opening_date',
        'archived_at',
        'created_at',
        'updated_at',
      ]),
    );
    expect(columns).not.toContain('archived');
    expect(columns).not.toContain('balance');
  });

  it('gives categories a type column, not kind', async () => {
    const columns = await tableColumns(driver, 'categories');
    expect(columns).toEqual(expect.arrayContaining(['type', 'archived_at']));
    expect(columns).not.toContain('kind');
  });

  it('creates the seeds ledger with name and applied_at', async () => {
    const columns = await tableColumns(driver, 'seeds');
    expect(columns).toEqual(['name', 'applied_at']);
  });

  it('gives movements type and updated_at columns', async () => {
    const columns = await tableColumns(driver, 'movements');
    expect(columns).toEqual(expect.arrayContaining(['type', 'created_at', 'updated_at', 'note']));
    expect(columns).not.toContain('kind');
  });

  it('rejects a category type outside income/expense', async () => {
    await expect(
      driver.run(
        "INSERT INTO categories (id, type, name, emoji, created_at, updated_at) VALUES ('c9', 'transfer', 'x', 'x', ?, ?);",
        [APPLIED_AT, APPLIED_AT],
      ),
    ).rejects.toThrow(/CHECK/i);
  });

  it('rejects a negative, fractional or text opening amount, but allows zero', async () => {
    const insert = (amount: SqlValue) =>
      driver.run(
        "INSERT INTO wallets (id, name, emoji, opening_amount, opening_date, created_at, updated_at) VALUES ('w9', 'x', 'x', ?, '2026-01-01', ?, ?);",
        [amount, APPLIED_AT, APPLIED_AT],
      );

    await expect(insert(-1)).rejects.toThrow(/CHECK/i);
    await expect(insert(1.5)).rejects.toThrow(/CHECK/i);
    await expect(insert('abc')).rejects.toThrow(/CHECK/i);
    await expect(insert(0)).resolves.toEqual({ changes: 1 });
  });

  it('creates exactly the five documented movement indexes', async () => {
    const indexes = await driver.all<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'index' AND name LIKE 'idx_%' ORDER BY name;",
    );
    expect(indexes.map((row) => row.name)).toEqual([
      'idx_movements_category_date',
      'idx_movements_date_created',
      'idx_movements_destination_date',
      'idx_movements_source_date',
      'idx_movements_wallet_date',
    ]);
  });
});

describe('amount check', () => {
  beforeEach(async () => {
    await init();
    await insertWallet(driver);
    await insertCategory(driver);
  });

  it("declares typeof(amount) = 'integer' AND amount > 0 in the DDL", async () => {
    const row = await driver.get<{ sql: string }>(
      "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'movements';",
    );
    expect(row?.sql).toMatch(/typeof\(amount\) = 'integer' AND amount > 0/);
  });

  it('accepts a positive integer amount', async () => {
    await expect(
      insertMovement(driver, { type: 'expense', amount: 500, walletId: 'w1', categoryId: 'c1' }),
    ).resolves.toBeUndefined();
  });

  it('rejects zero', async () => {
    await expect(
      insertMovement(driver, { type: 'expense', amount: 0, walletId: 'w1', categoryId: 'c1' }),
    ).rejects.toThrow(/CHECK/i);
  });

  it('rejects a fractional amount', async () => {
    await expect(
      insertMovement(driver, { type: 'expense', amount: 1.5, walletId: 'w1', categoryId: 'c1' }),
    ).rejects.toThrow(/CHECK/i);
  });

  it('rejects text that is not an integer', async () => {
    await expect(
      insertMovement(driver, { type: 'expense', amount: 'abc', walletId: 'w1', categoryId: 'c1' }),
    ).rejects.toThrow(/CHECK/i);
  });
});

describe('note length check', () => {
  beforeEach(async () => {
    await init();
    await insertWallet(driver);
    await insertCategory(driver);
  });

  it('accepts a 200 character note', async () => {
    await expect(
      insertMovement(driver, {
        type: 'expense',
        note: 'n'.repeat(200),
        walletId: 'w1',
        categoryId: 'c1',
      }),
    ).resolves.toBeUndefined();
  });

  it('rejects a 201 character note', async () => {
    await expect(
      insertMovement(driver, {
        type: 'expense',
        note: 'n'.repeat(201),
        walletId: 'w1',
        categoryId: 'c1',
      }),
    ).rejects.toThrow(/CHECK/i);
  });
});

describe('movement row shape check', () => {
  beforeEach(async () => {
    await init();
    await insertWallet(driver, 'w1');
    await insertWallet(driver, 'w2');
    await insertCategory(driver);
  });

  it('accepts an expense with wallet and category', async () => {
    await expect(
      insertMovement(driver, { type: 'expense', walletId: 'w1', categoryId: 'c1' }),
    ).resolves.toBeUndefined();
  });

  it('accepts a transfer between two distinct wallets with no category', async () => {
    await expect(
      insertMovement(driver, {
        type: 'transfer',
        sourceWalletId: 'w1',
        destinationWalletId: 'w2',
      }),
    ).resolves.toBeUndefined();
  });

  it('rejects a transfer whose source equals its destination', async () => {
    await expect(
      insertMovement(driver, {
        type: 'transfer',
        sourceWalletId: 'w1',
        destinationWalletId: 'w1',
      }),
    ).rejects.toThrow(/CHECK/i);
  });

  it('rejects a transfer that carries a category', async () => {
    await expect(
      insertMovement(driver, {
        type: 'transfer',
        categoryId: 'c1',
        sourceWalletId: 'w1',
        destinationWalletId: 'w2',
      }),
    ).rejects.toThrow(/CHECK/i);
  });

  it('rejects an expense without a wallet', async () => {
    await expect(
      insertMovement(driver, { type: 'expense', categoryId: 'c1' }),
    ).rejects.toThrow(/CHECK/i);
  });

  it('rejects an expense that also carries transfer wallets', async () => {
    await expect(
      insertMovement(driver, {
        type: 'expense',
        walletId: 'w1',
        categoryId: 'c1',
        sourceWalletId: 'w2',
      }),
    ).rejects.toThrow(/CHECK/i);
  });
});
