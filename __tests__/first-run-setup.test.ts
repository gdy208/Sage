import { openMemoryDriver } from '../src/db/drivers/node';
import type { SqlDriver } from '../src/db/driver';
import { initializeDatabase } from '../src/db/migrate';
import { createWallet, listWallets } from '../src/db/repositories/wallets';
import {
  computeBalance,
  computeMonthTotals,
  type Movement,
  type Wallet,
} from '../src/domain/balances';
import {
  buildWalletInput,
  firstRunMessage,
  parseOpeningAmount,
  toLocalDate,
  validateDrafts,
  type FirstRunIssueCode,
  type WalletDraft,
} from '../src/screens/firstRunLogic';
import { frenchStrings } from '../src/strings/fr';

const CREATED_AT = '2026-11-05T09:30:00.000Z';
const OPENING_DATE = '2026-11-05';
const TODAY = '2026-11-30';

let driver: SqlDriver;

beforeEach(async () => {
  driver = openMemoryDriver();
  await initializeDatabase(driver, { appliedAt: CREATED_AT });
});

afterEach(async () => {
  await driver.close();
});

function draft(partial: Partial<WalletDraft> & { readonly key: string }): WalletDraft {
  return { name: '', emoji: '', amountText: '', ...partial };
}

describe('starting balances (issue #10)', () => {
  it('changes the wallet balance but never the income totals', async () => {
    const id = await createWallet(
      driver,
      { name: 'Compte principal', emoji: '💰', openingAmount: 25000, openingDate: OPENING_DATE },
      CREATED_AT,
      () => 'w1',
    );
    const wallets = await listWallets(driver);
    const income: Movement = {
      id: 'm1',
      type: 'income',
      amount: 5000,
      date: '2026-11-10',
      createdAt: CREATED_AT,
      updatedAt: CREATED_AT,
      walletId: id,
      categoryId: 'c1',
    };

    // With no movements, the balance is exactly the starting balance…
    expect(computeBalance(wallets, [], id, TODAY)).toBe(25000);
    // …while income statistics stay untouched by it (invariant: starting
    // balances are excluded from income).
    expect(computeMonthTotals([], '2026-11')).toEqual({ income: 0, expense: 0, net: 0 });

    // A real income movement adds to the balance and is the only thing
    // counted as income for the month.
    expect(computeBalance(wallets, [income], id, TODAY)).toBe(30000);
    expect(computeMonthTotals([income], '2026-11')).toEqual({
      income: 5000,
      expense: 0,
      net: 5000,
    });
  });

  it('keeps a second wallet starting balance out of income as well', async () => {
    const wallets: Wallet[] = [
      {
        id: 'w1',
        name: 'Épargne',
        emoji: '🏦',
        openingAmount: 100000,
        openingDate: OPENING_DATE,
        archivedAt: null,
      },
    ];

    expect(computeBalance(wallets, [], 'w1', TODAY)).toBe(100000);
    expect(computeMonthTotals([], '2026-11').income).toBe(0);
    expect(computeMonthTotals([], '2026-12').income).toBe(0);
  });
});

describe('parseOpeningAmount', () => {
  it('accepts zero and positive integer FCFA values', () => {
    expect(parseOpeningAmount('0')).toEqual({ ok: true, amount: 0 });
    expect(parseOpeningAmount(' 25000 ')).toEqual({ ok: true, amount: 25000 });
  });

  it('reports an empty field with its own code', () => {
    expect(parseOpeningAmount('')).toEqual({ ok: false, code: 'emptyAmount' });
    expect(parseOpeningAmount('   ')).toEqual({ ok: false, code: 'emptyAmount' });
  });

  it('maps invalid input to the domain validation codes', () => {
    expect(parseOpeningAmount('abc')).toEqual({ ok: false, code: 'amount_not_finite' });
    expect(parseOpeningAmount('12.5')).toEqual({ ok: false, code: 'amount_not_integer' });
    expect(parseOpeningAmount('-100')).toEqual({ ok: false, code: 'amount_negative' });
    expect(parseOpeningAmount(String(Number.MAX_SAFE_INTEGER + 2))).toEqual({
      ok: false,
      code: 'amount_unsafe_integer',
    });
  });
});

describe('first-run draft validation', () => {
  it('reports the first problem of each row, keyed by draft', () => {
    const issues = validateDrafts([
      draft({ key: 'a', name: '  ', emoji: '💰', amountText: '1000' }),
      draft({ key: 'b', name: 'Courses', emoji: '', amountText: '1000' }),
      draft({ key: 'c', name: 'Courses', emoji: '🛒', amountText: '' }),
      draft({ key: 'd', name: 'Voyage', emoji: '✈️', amountText: '-5' }),
    ]);

    expect(issues).toEqual([
      { key: 'a', code: 'emptyName' },
      { key: 'b', code: 'emptyEmoji' },
      { key: 'c', code: 'emptyAmount' },
      { key: 'd', code: 'amount_negative' },
    ]);
  });

  it('returns no issue for a fully valid list', () => {
    expect(
      validateDrafts([draft({ key: 'a', name: 'Cash', emoji: '💰', amountText: '0' })]),
    ).toEqual([]);
  });

  it('builds a trimmed repository input only from valid drafts', () => {
    const input = buildWalletInput(
      draft({ key: 'a', name: '  Cash ', emoji: ' 💰', amountText: ' 5000 ' }),
      TODAY,
    );

    expect(input).toEqual({
      name: 'Cash',
      emoji: '💰',
      openingAmount: 5000,
      openingDate: TODAY,
    });
    expect(
      buildWalletInput(draft({ key: 'b', name: 'Cash', emoji: '💰', amountText: '' }), TODAY),
    ).toBeUndefined();
    expect(
      buildWalletInput(
        draft({ key: 'c', name: 'Cash', emoji: '💰', amountText: '5000' }),
        '2026-02-30',
      ),
    ).toBeUndefined();
  });
});

describe('French first-run strings', () => {
  /** Every `firstRun` key the boot screen and the first-run screen render. */
  const RENDERED_KEYS = [
    'addRow',
    'databaseError',
    'emojiLabel',
    'emojiPlaceholder',
    'emptyList',
    'loading',
    'nameLabel',
    'namePlaceholder',
    'noWallets',
    'openingAmountLabel',
    'openingAmountPlaceholder',
    'removeRow',
    'saveError',
    'subtitle',
    'submit',
    'title',
    'emptyAmount',
    'emptyEmoji',
    'emptyName',
  ];

  it('defines a non-empty French message for every rendered state', () => {
    expect(Object.keys(frenchStrings.firstRun).sort()).toEqual([...RENDERED_KEYS].sort());
    for (const key of RENDERED_KEYS) {
      const message = frenchStrings.firstRun[key as keyof typeof frenchStrings.firstRun];
      expect(typeof message).toBe('string');
      expect(message.length).toBeGreaterThan(0);
    }
  });

  it('translates every first-run problem code to a French message', () => {
    const codes: FirstRunIssueCode[] = [
      'emptyName',
      'emptyEmoji',
      'emptyAmount',
      'noWallets',
      'saveError',
      'amount_not_finite',
      'amount_not_integer',
      'amount_unsafe_integer',
      'amount_negative',
      'date_invalid',
    ];

    for (const code of codes) {
      expect(firstRunMessage(code).length).toBeGreaterThan(0);
    }
    expect(firstRunMessage('amount_negative')).toBe(
      frenchStrings.validationErrors.amount_negative,
    );
    expect(firstRunMessage('emptyAmount')).toBe(frenchStrings.firstRun.emptyAmount);
  });

  it('renders opening dates as device-local calendar dates', () => {
    expect(toLocalDate(new Date(2026, 0, 5))).toBe('2026-01-05');
    expect(toLocalDate(new Date(2026, 11, 31))).toBe('2026-12-31');
    expect(toLocalDate(new Date(2026, 2, 3))).toBe('2026-03-03');
  });
});
