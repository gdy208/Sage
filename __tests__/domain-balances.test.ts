import {
  computeAllBalances,
  computeBalance,
  computeCategoryTotals,
  computeMonthTotals,
  isNegativeBalance,
  isOpeningDateAllowed,
  isValidLocalDate,
  sortMovements,
} from '../src/domain/balances';
import type {
  ExpenseMovement,
  IncomeMovement,
  TransferMovement,
  Wallet,
} from '../src/domain/balances';

function makeWallet(id: string, openingAmount: number, openingDate = '2026-01-01'): Wallet {
  return { id, name: `Wallet ${id}`, emoji: '💰', openingAmount, openingDate, archivedAt: null };
}

function makeIncome(
  id: string,
  walletId: string,
  amount: number,
  date: string,
  createdAt = `${date}T08:00:00.000Z`,
): IncomeMovement {
  return {
    id,
    type: 'income',
    walletId,
    categoryId: 'cat-income',
    amount,
    date,
    createdAt,
    updatedAt: createdAt,
  };
}

function makeExpense(
  id: string,
  walletId: string,
  amount: number,
  date: string,
  createdAt = `${date}T08:00:00.000Z`,
): ExpenseMovement {
  return {
    id,
    type: 'expense',
    walletId,
    categoryId: 'cat-expense',
    amount,
    date,
    createdAt,
    updatedAt: createdAt,
  };
}

function makeTransfer(
  id: string,
  sourceWalletId: string,
  destinationWalletId: string,
  amount: number,
  date: string,
  createdAt = `${date}T08:00:00.000Z`,
): TransferMovement {
  return {
    id,
    type: 'transfer',
    sourceWalletId,
    destinationWalletId,
    amount,
    date,
    createdAt,
    updatedAt: createdAt,
  };
}

describe('section 7.1: opening amount only', () => {
  it('returns the opening amount on and after the opening date', () => {
    const wallet = makeWallet('w1', 5000, '2026-01-01');
    expect(computeBalance([wallet], [], 'w1', '2026-01-01')).toBe(5000);
    expect(computeBalance([wallet], [], 'w1', '2026-01-02')).toBe(5000);
    expect(computeBalance([wallet], [], 'w1', '2026-12-31')).toBe(5000);
  });

  it('returns zero for a zero opening amount', () => {
    const wallet = makeWallet('w1', 0, '2026-01-01');
    expect(computeBalance([wallet], [], 'w1', '2026-01-01')).toBe(0);
    expect(computeBalance([wallet], [], 'w1', '2026-06-30')).toBe(0);
  });
});

describe('section 7.2: before opening', () => {
  it('returns zero when the as-of date is before the opening date', () => {
    const wallet = makeWallet('w1', 5000, '2026-03-01');
    expect(computeBalance([wallet], [], 'w1', '2026-02-28')).toBe(0);
    expect(computeBalance([wallet], [], 'w1', '2026-01-15')).toBe(0);
  });

  it('cannot apply a movement dated before the opening date', () => {
    const wallet = makeWallet('w1', 5000, '2026-03-01');
    const preOpening = makeIncome('m1', 'w1', 700, '2026-02-27');
    expect(computeBalance([wallet], [preOpening], 'w1', '2026-03-10')).toBe(5000);
    expect(computeBalance([wallet], [preOpening], 'w1', '2026-02-28')).toBe(0);
  });
});

describe('section 7.3: opening date boundary', () => {
  it('includes a movement on the opening date and ignores the previous day', () => {
    const wallet = makeWallet('w1', 1000, '2026-05-05');
    const onOpeningDate = makeIncome('m-on', 'w1', 200, '2026-05-05');
    const dayBefore = makeIncome('m-before', 'w1', 999, '2026-05-04');
    expect(computeBalance([wallet], [onOpeningDate], 'w1', '2026-05-05')).toBe(1200);
    // Rejection of the previous date at entry time belongs to validation
    // (issue #9); the calculation side never applies it.
    expect(computeBalance([wallet], [dayBefore], 'w1', '2026-05-05')).toBe(1000);
  });
});

describe('section 7.4: income', () => {
  it('adds income to only the referenced wallet', () => {
    const w1 = makeWallet('w1', 1000);
    const w2 = makeWallet('w2', 2000);
    const movement = makeIncome('m1', 'w1', 500, '2026-01-10');
    expect(computeBalance([w1, w2], [movement], 'w1', '2026-01-31')).toBe(1500);
    expect(computeBalance([w1, w2], [movement], 'w2', '2026-01-31')).toBe(2000);
  });
});

describe('section 7.5: expense', () => {
  it('subtracts expense from only the referenced wallet', () => {
    const w1 = makeWallet('w1', 1000);
    const w2 = makeWallet('w2', 2000);
    const movement = makeExpense('m1', 'w1', 300, '2026-01-10');
    expect(computeBalance([w1, w2], [movement], 'w1', '2026-01-31')).toBe(700);
    expect(computeBalance([w1, w2], [movement], 'w2', '2026-01-31')).toBe(2000);
  });
});

describe('section 7.6: negative balance', () => {
  it('yields a negative balance without clamping', () => {
    const wallet = makeWallet('w1', 1000);
    const movement = makeExpense('m1', 'w1', 3000, '2026-01-10');
    const balance = computeBalance([wallet], [movement], 'w1', '2026-01-31');
    expect(balance).toBe(-2000);
    expect(isNegativeBalance(balance)).toBe(true);
  });

  it('flags only a negative result with the warning predicate', () => {
    expect(isNegativeBalance(-1)).toBe(true);
    expect(isNegativeBalance(0)).toBe(false);
    expect(isNegativeBalance(250)).toBe(false);
  });
});

describe('section 7.7: transfers', () => {
  it('subtracts from the source and adds to the destination equally', () => {
    const source = makeWallet('a', 10000);
    const destination = makeWallet('b', 0);
    const transfer = makeTransfer('t1', 'a', 'b', 2500, '2026-01-15');
    expect(computeBalance([source, destination], [transfer], 'a', '2026-01-31')).toBe(7500);
    expect(computeBalance([source, destination], [transfer], 'b', '2026-01-31')).toBe(2500);
  });

  it('leaves the aggregate of wallet balances unchanged', () => {
    const wallets = [makeWallet('a', 10000), makeWallet('b', 0), makeWallet('c', 4000)];
    const transfer = makeTransfer('t1', 'a', 'b', 2500, '2026-01-15');
    const before = computeAllBalances(wallets, [], '2026-01-31');
    const after = computeAllBalances(wallets, [transfer], '2026-01-31');
    const sum = (balances: Record<string, number>) =>
      Object.values(balances).reduce((total, value) => total + value, 0);
    expect(sum(after)).toBe(sum(before));
    expect(after).toEqual({ a: 7500, b: 2500, c: 4000 });
  });
});

describe('section 7.8: transfer opening boundary', () => {
  it('applies a transfer only on or after the later of the two opening dates', () => {
    const source = makeWallet('a', 10000, '2026-01-01');
    const destination = makeWallet('b', 0, '2026-03-01');
    const wallets = [source, destination];
    // Before the destination opens the transfer is not valid for either
    // wallet; entry-time rejection is validation's job (issue #9).
    const tooEarly = makeTransfer('t-early', 'a', 'b', 1000, '2026-02-15');
    expect(computeAllBalances(wallets, [tooEarly], '2026-03-31')).toEqual({ a: 10000, b: 0 });
    const onBoundary = makeTransfer('t-boundary', 'a', 'b', 1000, '2026-03-01');
    expect(computeAllBalances(wallets, [onBoundary], '2026-03-31')).toEqual({ a: 9000, b: 1000 });
  });
});

describe('section 7.9: as-of cutoff', () => {
  it('ignores movements dated after the as-of date', () => {
    const wallet = makeWallet('w1', 1000, '2026-01-01');
    const movements = [
      makeIncome('m1', 'w1', 500, '2026-01-10'),
      makeIncome('m2', 'w1', 700, '2026-01-20'),
    ];
    expect(computeBalance([wallet], movements, 'w1', '2026-01-15')).toBe(1500);
    expect(computeBalance([wallet], movements, 'w1', '2026-01-20')).toBe(2200);
    expect(computeBalance([wallet], movements, 'w1', '2026-01-31')).toBe(2200);
  });
});

describe('section 7.10: multiple wallets', () => {
  it('affects only the participant wallets and leaves unrelated wallets unchanged', () => {
    const w1 = makeWallet('w1', 1000);
    const w2 = makeWallet('w2', 2000);
    const w3 = makeWallet('w3', 3000);
    const movements = [
      makeIncome('m1', 'w1', 500, '2026-01-05'),
      makeExpense('m2', 'w2', 200, '2026-01-06'),
      makeTransfer('t1', 'w1', 'w3', 300, '2026-01-07'),
    ];
    expect(computeAllBalances([w1, w2, w3], movements, '2026-01-31')).toEqual({
      w1: 1200,
      w2: 1800,
      w3: 3300,
    });
  });
});

describe('section 7.11: same-day ordering', () => {
  it('orders by date, then createdAt, then movement id as tie-breaker', () => {
    const movements = [
      makeIncome('m-later', 'w1', 100, '2026-01-05', '2026-01-05T10:00:00.000Z'),
      makeIncome('m-b', 'w1', 100, '2026-01-05', '2026-01-05T10:00:00.000Z'),
      makeIncome('m-prev', 'w1', 100, '2026-01-04'),
      makeIncome('m-earlier', 'w1', 100, '2026-01-05', '2026-01-05T09:00:00.000Z'),
      makeIncome('m-a', 'w1', 100, '2026-01-05', '2026-01-05T10:00:00.000Z'),
    ];
    expect(sortMovements(movements).map((movement) => movement.id)).toEqual([
      'm-prev',
      'm-earlier',
      'm-a',
      'm-b',
      'm-later',
    ]);
    // The input array is not mutated.
    expect(movements.map((movement) => movement.id)).toEqual([
      'm-later',
      'm-b',
      'm-prev',
      'm-earlier',
      'm-a',
    ]);
  });

  it('includes every same-day movement in the end-of-day balance regardless of input order', () => {
    const w1 = makeWallet('w1', 1000);
    const w2 = makeWallet('w2', 0);
    const sameDay = [
      makeIncome('m1', 'w1', 500, '2026-01-10', '2026-01-10T09:00:00.000Z'),
      makeExpense('m2', 'w1', 200, '2026-01-10', '2026-01-10T10:00:00.000Z'),
      makeTransfer('t1', 'w1', 'w2', 100, '2026-01-10', '2026-01-10T11:00:00.000Z'),
    ];
    const reversed = [...sameDay].reverse();
    const wallets = [w1, w2];
    const asOf = '2026-01-10';
    expect(computeBalance(wallets, sameDay, 'w1', asOf)).toBe(1200);
    expect(computeBalance(wallets, reversed, 'w1', asOf)).toBe(1200);
    expect(computeBalance(wallets, sameDay, 'w2', asOf)).toBe(100);
    expect(computeBalance(wallets, reversed, 'w2', asOf)).toBe(100);
  });
});

describe('section 7.12: opening-amount edit impact', () => {
  const movements = [
    makeIncome('m1', 'w1', 1000, '2026-01-10'),
    makeExpense('m2', 'w1', 400, '2026-01-20'),
  ];

  it('recomputes current and from-opening balances by exactly the difference', () => {
    const wallet = makeWallet('w1', 5000, '2026-01-01');
    const edited = { ...wallet, openingAmount: 5500 };
    const currentBefore = computeBalance([wallet], movements, 'w1', '2026-01-31');
    const currentAfter = computeBalance([edited], movements, 'w1', '2026-01-31');
    expect(currentBefore).toBe(5600);
    expect(currentAfter - currentBefore).toBe(500);
    const openingBefore = computeBalance([wallet], movements, 'w1', '2026-01-01');
    const openingAfter = computeBalance([edited], movements, 'w1', '2026-01-01');
    expect(openingBefore).toBe(5000);
    expect(openingAfter - openingBefore).toBe(500);
  });

  it('does not change income or expense totals', () => {
    const wallet = makeWallet('w1', 5000, '2026-01-01');
    const edited = { ...wallet, openingAmount: 999999 };
    // The balance moves by exactly the opening-amount difference...
    expect(computeBalance([wallet], movements, 'w1', '2026-01-31')).toBe(5600);
    expect(computeBalance([edited], movements, 'w1', '2026-01-31')).toBe(1000599);
    // ...while totals and breakdowns never take wallets as input and stay put.
    expect(computeMonthTotals(movements, '2026-01')).toEqual({
      income: 1000,
      expense: 400,
      net: 600,
    });
    expect(computeCategoryTotals(movements, '2026-01')).toEqual([
      { categoryId: 'cat-expense', income: 0, expense: 400 },
      { categoryId: 'cat-income', income: 1000, expense: 0 },
    ]);
  });
});

describe('section 7.13: opening-date edit constraint', () => {
  it('recomputes historical balances when the opening date moves earlier, without touching movements or totals', () => {
    const wallet = makeWallet('w1', 5000, '2026-06-01');
    const movements = [makeIncome('m1', 'w1', 1000, '2026-07-05')];
    const edited = { ...wallet, openingDate: '2026-03-01' };
    // As-of dates that were before the original opening date.
    expect(computeBalance([wallet], movements, 'w1', '2026-04-15')).toBe(0);
    expect(computeBalance([edited], movements, 'w1', '2026-04-15')).toBe(5000);
    expect(computeBalance([wallet], movements, 'w1', '2026-05-31')).toBe(0);
    expect(computeBalance([edited], movements, 'w1', '2026-05-31')).toBe(5000);
    // Balances on or after the original opening date are unchanged.
    expect(computeBalance([wallet], movements, 'w1', '2026-07-31')).toBe(6000);
    expect(computeBalance([edited], movements, 'w1', '2026-07-31')).toBe(6000);
    // Movements and totals are untouched by the edit.
    expect(movements).toEqual([makeIncome('m1', 'w1', 1000, '2026-07-05')]);
    expect(computeMonthTotals(movements, '2026-07')).toEqual({
      income: 1000,
      expense: 0,
      net: 1000,
    });
  });

  it('rejects an opening date later than the wallet earliest movement but allows earlier ones', () => {
    const wallet = makeWallet('w1', 1000, '2026-01-01');
    const movements = [
      makeIncome('m-w1', 'w1', 100, '2026-01-20'),
      makeIncome('m-w2', 'w2', 100, '2026-01-05'),
    ];
    expect(isOpeningDateAllowed(wallet, movements, '2026-01-20')).toBe(true);
    expect(isOpeningDateAllowed(wallet, movements, '2026-01-10')).toBe(true);
    expect(isOpeningDateAllowed(wallet, movements, '2026-01-21')).toBe(false);
    // A movement on another wallet does not constrain this wallet.
    expect(isOpeningDateAllowed(wallet, movements, '2026-01-15')).toBe(true);
    expect(isOpeningDateAllowed(makeWallet('fresh', 0), [], '2030-01-01')).toBe(true);
  });
});

describe('section 7.14: archive behavior', () => {
  it('changes no balance or statistic when a wallet is archived or restored', () => {
    const active = makeWallet('w1', 5000);
    const archived: Wallet = { ...active, archivedAt: '2026-12-01T00:00:00.000Z' };
    const other = makeWallet('w2', 1000);
    const movements = [
      makeIncome('m1', 'w1', 300, '2026-01-10'),
      makeExpense('m2', 'w1', 100, '2026-01-11'),
    ];
    const asOf = '2026-01-31';
    expect(computeBalance([active, other], movements, 'w1', asOf)).toBe(
      computeBalance([archived, other], movements, 'w1', asOf),
    );
    expect(computeAllBalances([active, other], movements, asOf)).toEqual(
      computeAllBalances([archived, other], movements, asOf),
    );
    // Category archiving is likewise invisible: totals are computed from
    // movements only and never receive category records.
    expect(computeMonthTotals(movements, '2026-01')).toEqual({
      income: 300,
      expense: 100,
      net: 200,
    });
    expect(computeCategoryTotals(movements, '2026-01')).toEqual([
      { categoryId: 'cat-expense', income: 0, expense: 100 },
      { categoryId: 'cat-income', income: 300, expense: 0 },
    ]);
  });
});

describe('section 7.15: empty inputs', () => {
  it('returns the opening amount for a known wallet with no movements', () => {
    const wallet = makeWallet('w1', 5000, '2026-01-01');
    expect(computeBalance([wallet], [], 'w1', '2026-01-01')).toBe(5000);
    expect(computeBalance([wallet], [], 'w1', '2026-09-09')).toBe(5000);
    expect(computeAllBalances([wallet], [], '2026-09-09')).toEqual({ w1: 5000 });
  });

  it('throws instead of fabricating a balance for an unknown wallet', () => {
    const wallet = makeWallet('w1', 5000);
    expect(() => computeBalance([wallet], [], 'ghost', '2026-01-31')).toThrow(/unknown wallet id/);
    expect(computeAllBalances([], [], '2026-01-31')).toEqual({});
  });
});

describe('issue: empty movement lists produce zero totals', () => {
  it('returns zero month totals and an empty category breakdown', () => {
    expect(computeMonthTotals([], '2026-01')).toEqual({ income: 0, expense: 0, net: 0 });
    expect(computeCategoryTotals([])).toEqual([]);
    expect(computeCategoryTotals([], '2026-01')).toEqual([]);
    expect(sortMovements([])).toEqual([]);
  });
});

describe('section 7.16: totals exclusions', () => {
  const wallets = [makeWallet('a', 100000), makeWallet('b', 90000)];
  const transfer = makeTransfer('t1', 'a', 'b', 5000, '2026-01-15');
  const income = makeIncome('m1', 'a', 2000, '2026-01-05');
  const expense = makeExpense('m2', 'a', 700, '2026-01-20');

  it('never counts opening amounts or transfers in income/expense totals, while movements do', () => {
    const movements = [transfer, income, expense];
    // Opening amounts are not movements: wallets are not even an input here,
    // yet the large openings above must not leak into the statistics.
    expect(computeMonthTotals(movements, '2026-01')).toEqual({
      income: 2000,
      expense: 700,
      net: 1300,
    });
    // Adding or resizing openings changes balances but not totals.
    const richer = wallets.map((wallet) => ({ ...wallet, openingAmount: 999999 }));
    expect(computeAllBalances(wallets, movements, '2026-01-31')).toEqual({
      a: 96300, // 100000 + 2000 - 700 - 5000
      b: 95000, // 90000 + 5000 received
    });
    expect(computeAllBalances(richer, movements, '2026-01-31')).toEqual({
      a: 996299,
      b: 1004999,
    });
    // Income and expense movements do change totals.
    const withMoreIncome = [...movements, makeIncome('m3', 'b', 3000, '2026-01-25')];
    expect(computeMonthTotals(withMoreIncome, '2026-01')).toEqual({
      income: 5000,
      expense: 700,
      net: 4300,
    });
  });

  it('excludes transfers from the category breakdown', () => {
    const movements = [transfer, income, expense];
    expect(computeCategoryTotals(movements)).toEqual([
      { categoryId: 'cat-expense', income: 0, expense: 700 },
      { categoryId: 'cat-income', income: 2000, expense: 0 },
    ]);
    expect(computeCategoryTotals(movements, '2026-02')).toEqual([]);
  });
});

describe('section 7.17: transfer conservation (property-style)', () => {
  it('keeps source delta plus destination delta at zero for every valid transfer', () => {
    const wallets = [
      makeWallet('a', 10000, '2026-01-01'),
      makeWallet('b', 0, '2026-01-01'),
      makeWallet('c', 3000, '2026-02-01'),
    ];
    const transfers = [
      makeTransfer('t1', 'a', 'b', 1000, '2026-01-10'),
      makeTransfer('t2', 'b', 'c', 400, '2026-02-05'),
      makeTransfer('t3', 'c', 'a', 250, '2026-02-20'),
      makeTransfer('t4', 'a', 'c', 777, '2026-03-01'),
      makeTransfer('t5', 'c', 'b', 1, '2026-03-15'),
    ];
    const asOf = '2026-03-31';
    const base = computeAllBalances(wallets, [], asOf);
    const baseSum = Object.values(base).reduce((total, value) => total + value, 0);
    for (const transfer of transfers) {
      const after = computeAllBalances(wallets, [transfer], asOf);
      const deltas = Object.keys(base).map((walletId) => after[walletId] - base[walletId]);
      expect(deltas.reduce((total, delta) => total + delta, 0)).toBe(0);
      expect(after[transfer.sourceWalletId] - base[transfer.sourceWalletId]).toBe(-transfer.amount);
      expect(after[transfer.destinationWalletId] - base[transfer.destinationWalletId]).toBe(
        transfer.amount,
      );
      expect(
        Object.values(after).reduce((total, value) => total + value, 0),
      ).toBe(baseSum);
    }
  });
});

describe('invalid dates', () => {
  it('throws on a malformed or impossible as-of date', () => {
    const wallet = makeWallet('w1', 1000);
    const invalidDates = [
      '2026-02-30',
      '2026-13-01',
      '2026-00-10',
      '2026-1-01',
      '01/01/2026',
      'not-a-date',
      '2026-01-01T00:00:00Z',
      '',
    ];
    for (const asOfDate of invalidDates) {
      expect(() => computeBalance([wallet], [], 'w1', asOfDate)).toThrow(/invalid asOfDate/);
      expect(() => computeAllBalances([wallet], [], asOfDate)).toThrow(/invalid asOfDate/);
    }
  });

  it('throws on an invalid movement date', () => {
    const wallet = makeWallet('w1', 1000);
    const movement = makeIncome('m1', 'w1', 100, '2026-02-30');
    expect(() => computeBalance([wallet], [movement], 'w1', '2026-03-31')).toThrow(
      /invalid movement "m1" date/,
    );
    expect(() => computeMonthTotals([movement], '2026-01')).toThrow(/invalid movement "m1" date/);
    expect(() => sortMovements([movement])).toThrow(/invalid movement "m1" date/);
  });

  it('throws on an invalid wallet opening date', () => {
    const wallet = makeWallet('w1', 1000, '2026-02-30');
    expect(() => computeBalance([wallet], [], 'w1', '2026-03-31')).toThrow(
      /invalid wallet "w1" openingDate/,
    );
    expect(() => computeAllBalances([wallet], [], '2026-03-31')).toThrow(
      /invalid wallet "w1" openingDate/,
    );
  });

  it('throws on an invalid month key', () => {
    const invalidMonths = ['2026-13', '2026-00', '2026-1', '2026-01-01', 'January 2026', ''];
    for (const month of invalidMonths) {
      expect(() => computeMonthTotals([], month)).toThrow(/invalid month/);
      expect(() => computeCategoryTotals([], month)).toThrow(/invalid month/);
    }
  });

  it('accepts only real Gregorian dates, including leap days', () => {
    expect(isValidLocalDate('2024-02-29')).toBe(true);
    expect(isValidLocalDate('2026-04-30')).toBe(true);
    expect(isValidLocalDate('2026-12-31')).toBe(true);
    expect(isValidLocalDate('2026-02-29')).toBe(false);
    expect(isValidLocalDate('2100-02-29')).toBe(false);
    expect(isValidLocalDate('2026-04-31')).toBe(false);
    expect(isValidLocalDate('20261-01-01')).toBe(false);
    expect(isValidLocalDate('garbage')).toBe(false);
  });

  it('returns false from isOpeningDateAllowed for an invalid new opening date', () => {
    const wallet = makeWallet('w1', 1000);
    expect(isOpeningDateAllowed(wallet, [], '2026-02-30')).toBe(false);
    expect(isOpeningDateAllowed(wallet, [], 'nope')).toBe(false);
  });

  it('throws on an unsafe or fractional amount', () => {
    const unsafe = 2 ** 53;
    const wallet = makeWallet('w1', 1000);
    expect(() =>
      computeBalance([wallet], [makeIncome('m1', 'w1', unsafe, '2026-01-05')], 'w1', '2026-01-31'),
    ).toThrow(/unsafe amount for movement "m1"/);
    expect(() =>
      computeBalance([wallet], [makeIncome('m1', 'w1', 10.5, '2026-01-05')], 'w1', '2026-01-31'),
    ).toThrow(/unsafe amount for movement "m1"/);
    expect(() => computeBalance([makeWallet('w2', unsafe)], [], 'w2', '2026-01-31')).toThrow(
      /unsafe amount for wallet "w2" openingAmount/,
    );
  });

  it('throws when a transfer references a wallet outside the wallet list', () => {
    const source = makeWallet('a', 1000);
    const transfer = makeTransfer('t1', 'a', 'ghost', 100, '2026-01-10');
    expect(() => computeBalance([source], [transfer], 'a', '2026-01-31')).toThrow(
      /transfer "t1" references unknown wallet "ghost"/,
    );
    expect(() => computeAllBalances([source], [transfer], '2026-01-31')).toThrow(
      /transfer "t1" references unknown wallet "ghost"/,
    );
  });

  it('throws on an unparsable createdAt timestamp when sorting', () => {
    const movement = makeIncome('m1', 'w1', 100, '2026-01-05', 'not-a-timestamp');
    expect(() => sortMovements([movement])).toThrow(/invalid createdAt in movement "m1"/);
  });
});
